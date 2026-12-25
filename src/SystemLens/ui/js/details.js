import { h, s, set, raw, named, attr, css, show, num, pct, temp, watt, ghz, volt, bytes, capacity, rate, netRate, link, level, duration, boardKind } from './util.js';
import { Chart, history } from './chart.js';
import { chip, dimms, card, drive, board, fan } from './drawings.js';
import { discrete, primaryNet, allFans, meter, when } from './sections.js';

const percent = v => Math.round(v) + '%';
const panel = (title, ...kids) => h('div', { class: 'panel' }, title ? h('h3', { text: title }) : null, kids);
const plot = (title, series, o) => { const c = new Chart(series, { axis: true, window: 900, ...o }), now = h('b'), el = h('div', { class: 'plot' }, h('h3', {}, title, now), c.el); return { el, set: v => set(now, v) }; };

/** A list of label and value pairs that is recomputed on every tick; rows without a value disappear. */
function specs(read) {
  const el = h('dl', { class: 'specs' }), rows = [];
  return { el, update(x) {
    const list = read(x).filter(r => r && r[1] != null && r[1] !== '' && r[1] !== '–');
    while (rows.length < list.length) { const r = { dt: h('dt'), dd: h('dd') }; rows.push(r); el.append(r.dt, r.dd); }
    rows.forEach((r, i) => { show(r.dt, i < list.length); show(r.dd, i < list.length); if (i < list.length) { set(r.dt, list[i][0]); set(r.dd, String(list[i][1])); attr(r.dd, 'data-level', list[i][2] ?? ''); } });
  } };
}
const extremes = key => { const a = (history.series[key] ?? []).slice(-900).filter(v => v != null); return a.length ? [Math.min(...a), a.reduce((p, q) => p + q, 0) / a.length, Math.max(...a)] : null; };
const range = (label, key, f) => { const e = extremes(key); return e && [label, `${f(e[0])} to ${f(e[2])}, average ${f(e[1])}`]; };
const all = list => x => list.forEach(q => q.update(x));
const readings = (list, f, kind) => list.map(t => [t.name, f(t.value), kind ? level(typeof kind === 'function' ? kind(t.name) : kind, t.value) : '']);

/** Temperatures of the board. Those the board only numbers can be given a name; "VRM", "Chipset" and "Motherboard" then find their place in the drawing. */
function boardTemps(list, ctx) {
  const rows = list.map(t => { const dd = h('dd'), dt = h('dt', {}, /\d$/.test(t.name) ? h('input', { class: 'rename', value: named(t.name), 'aria-label': 'Sensor name', title: 'Click to rename', maxlength: 28, onchange: e => { ctx.rename(t.name, e.target.value.trim()); e.target.value = named(t.name); }, onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); } }) : named(t.name)); return { name: t.name, dt, dd }; });
  return { el: h('dl', { class: 'specs' }, rows.flatMap(r => [r.dt, r.dd])), update(x) { rows.forEach(r => { const v = x.board.temps.find(t => t.name === r.name)?.value; set(r.dd, temp(v)); attr(r.dd, 'data-level', level(boardKind(named(r.name)), v)); }); } };
}

export const DETAILS = {
  cpu(root, m, x) {
    const load = plot('Load', [{ key: 'cpu', color: 'c1', label: 'Load' }], { max: 100, format: percent }), small = [];
    if (x.cpu.temp) small.push([plot('Temperature', [{ key: 'cpuT', color: 'c1', label: 'Temperature' }], { max: 110, format: temp }), y => temp(y.cpu.temp)]);
    if (x.cpu.power) small.push([plot('Package power', [{ key: 'cpuP', color: 'c1', label: 'Power' }], { floor: 50, format: watt }), y => watt(y.cpu.power)]);
    small.push([plot('Clock', [{ key: 'cpuC', color: 'c1', label: 'Clock' }], { floor: 5000, format: ghz }), y => ghz(y.cpu.clock)]);
    const die = chip(m.cpuCores || 1, m.cpuThreads);
    const facts = specs(() => [['Cores', m.cpuCores], ['Threads', m.cpuThreads], ['Socket', m.cpuSocket], ['Base clock', ghz(m.cpuBaseMhz)], ['L2 cache', bytes(m.cpuL2, 0)], ['L3 cache', bytes(m.cpuL3, 0)]]);
    const last = specs(() => [range('Load', 'cpu', pct), range('Temperature', 'cpuT', temp), range('Power', 'cpuP', watt)]);
    const sched = specs(y => [['Context switches', num(y.cpu.contextSwitches) + ' per second'], ['Threads waiting', num(y.cpu.queue)], ['Interrupt time', num(y.cpu.interrupt, 1) + '%'], ['Deferred calls', num(y.cpu.dpc, 1) + '%']]);
    const temps = specs(y => [...readings(y.cpu.temps, temp, 'cpu'), ['Core voltage', volt(y.cpu.voltage)]]);
    root.append(h('div', { class: 'main' }, load.el, h('div', { class: 'trio' }, small.map(q => q[0].el))), h('aside', {}, die.el, panel('Specification', facts.el), panel('Last 15 minutes', last.el), panel('Scheduler', sched.el), x.cpu.temps.length ? panel('Sensors', temps.el) : ''));
    return y => { load.set(pct(y.cpu.load)); small.forEach(([p, f]) => p.set(f(y))); die.update(y.cpu); all([facts, last, sched, temps])(y); };
  },

  memory(root, m) {
    const use = plot('In use', [{ key: 'mem', color: 'c2', label: 'In use' }], { max: 100, format: percent }), sticks = dimms(m);
    const parts = [['In use', 1, y => y.used - 0], ['Cached', .5, y => Math.min(y.cached, y.available)], ['Free', .16, y => Math.max(0, y.available - y.cached)]].map(([n, o, f]) => ({ f, i: h('i', { style: `opacity:${o}` }), b: h('b'), n }));
    const facts = specs(y => { const q = y.memory; return [['Installed', bytes(m.dimms.reduce((a, d) => a + d.size, 0), 0)], ['Usable', bytes(q.total)], ['Committed', `${bytes(q.commit)} of ${bytes(q.commitLimit)}`], ['Paged pool', bytes(q.paged)], ['Non-paged pool', bytes(q.nonpaged)], ['Page faults', num(q.pageFaults) + ' per second'], ['Pages read or written', num(q.pagesPerSec) + ' per second'], ...readings(q.temps, temp, 'dimm')]; });
    root.append(h('div', { class: 'main' }, use.el, h('div', { class: 'compose' }, h('div', { class: 'stack' }, parts.map(p => p.i)), h('div', { class: 'legend' }, parts.map(p => h('span', { style: `--o:${getOpacity(p.i)}` }, p.n + ' ', p.b))))), h('aside', {}, sticks.el, panel('Usage', facts.el), panel('Modules', h('div', { class: 'cards' }, m.dimms.map(d => h('div', {}, h('b', { text: [d.maker, bytes(d.size, 0)].filter(Boolean).join(' ') }), h('span', { text: d.part }), h('span', { text: [d.bank.replace(/^P0 /, '').replace('CHANNEL', 'Channel'), d.slot, `${d.type} at ${d.speed} MT/s`, d.voltage ? volt(d.voltage) : ''].filter(Boolean).join(', ') })))))));
    return y => { use.set(bytes(y.memory.used)); parts.forEach(p => { const v = p.f(y.memory); css(p.i, 'flex-grow', (v / y.memory.total).toFixed(4)); set(p.b, bytes(v)); }); sticks.update(y.memory); facts.update(y); };
  },

  gpu(root, m, x) {
    const id = discrete(x).id, at = y => y.gpus.find(g => g.id === id) ?? y.gpus[0], g0 = at(x), k = x.gpus.indexOf(g0), key = q => `g${k}${q}`;
    const load = plot('Load', [{ key: key(''), color: 'c3', label: 'Load' }], { max: 100, format: percent }), small = [];
    if (g0.temp) small.push([plot('Temperature', [{ key: key('T'), color: 'c3', label: 'Temperature' }], { max: 110, format: temp }), g => temp(g.temp)]);
    if (g0.power) small.push([plot('Board power', [{ key: key('P'), color: 'c3', label: 'Power' }], { floor: 100, format: watt }), g => watt(g.power)]);
    if (g0.vramUsed) small.push([plot('Video memory', [{ key: key('V'), color: 'c3', label: 'Used' }], { ...(g0.vramTotal ? { max: g0.vramTotal } : { bytes: true }), format: v => bytes(v, 0) }), g => bytes(g.vramUsed)]);
    const art = card(g0.fans.length === 1 ? 3 : g0.fans.length, g0.integrated), engines = h('div', { class: 'bars' }), bars = new Map();
    const facts = specs(y => { const g = at(y); return [['Hot spot', temp(g.hotSpot), level('hot', g.hotSpot)], ['Memory temperature', temp(g.memTemp), level('vram', g.memTemp)], ['Core clock', ghz(g.clock)], ['Memory clock', ghz(g.memClock)], ['Core voltage', volt(g.voltage)], ...g.fans.map((f, i) => [f.name.replace('GPU ', ''), `${num(f.value)} rpm${g.fanDuty[i] ? ', ' + pct(g.fanDuty[i].value) : ''}`]), ['Frame rate', g.fps ? num(g.fps) + ' fps' : ''], ['PCIe received', g.pcieRx ? rate(g.pcieRx) : ''], ['PCIe sent', g.pcieTx ? rate(g.pcieTx) : ''], ['Driver', Object.entries(m.gpuDrivers).find(([n]) => n.includes(g.name) || g.name.includes(n))?.[1]]]; });
    const last = specs(() => [range('Load', key(''), pct), range('Temperature', key('T'), temp), range('Power', key('P'), watt)]);
    const others = x.gpus.filter(g => g !== g0), more = specs(y => y.gpus.filter(g => g.id !== id).map(g => [g.name, [pct(g.load), temp(g.temp)].filter(v => v !== '–').join(', ')]));
    root.append(h('div', { class: 'main' }, load.el, h('div', { class: 'trio' }, small.map(q => q[0].el))), h('aside', {}, art?.el ?? '', panel('Sensors', facts.el), panel('Last 15 minutes', last.el), g0.engines.length ? panel('Engines', engines) : '', others.length ? panel('Other adapters', more.el) : ''));
    return y => { const g = at(y); load.set(pct(g.load)); small.forEach(([p, f]) => p.set(f(g))); art?.update(g); all([facts, last, more])(y);
      for (const e of g.engines) { if (!bars.has(e.name)) { if (bars.size >= 6) continue; const M = meter('c3'), b = h('b'); bars.set(e.name, { M, b }); engines.append(h('div', { class: 'row' }, h('span', { text: e.name }), M.el, b)); } const r = bars.get(e.name); r.M.set(e.value); set(r.b, pct(e.value)); } };
  },

  board(root, m, x, ctx) {
    const b = board(m, x), temps = boardTemps(x.board.temps, ctx), volts = specs(y => readings(y.board.voltages, volt)), fans = specs(y => y.board.fans.map(f => [named(f.name), num(f.value) + ' rpm']));
    const facts = specs(() => [['Maker', m.boardMaker], ['Model', m.boardModel], ['Revision', m.boardVersion], ['Chipset', m.boardChip], ['System', [m.systemMaker, m.systemModel].filter(Boolean).join(' ')], ['Firmware', [m.biosVendor, m.biosVersion].filter(Boolean).join(' ')], ['Firmware date', m.biosDate], ['Secure Boot', m.secureBoot == null ? '' : m.secureBoot ? 'On' : 'Off'], ['Memory integrity', m.coreIsolation == null ? '' : m.coreIsolation ? 'On' : 'Off']]);
    root.append(h('div', { class: 'main plain' }, b.el), h('aside', {}, panel('Identity', facts.el), x.board.temps.length ? panel('Temperatures', temps.el) : '', x.board.voltages.length ? panel('Voltages', volts.el) : '', x.board.fans.length ? panel('Fan headers', fans.el) : '',
      m.expansionSlots.length ? panel('Slots', h('dl', { class: 'specs' }, m.expansionSlots.map(n => [h('dt', { text: n.replace(/\(.*\)/, '') }), h('dd', { text: m.usedSlots.includes(n) ? 'Occupied' : 'Empty' })]))) : ''));
    return y => { b.update(y); all([facts, temps, volts, fans])(y); };
  },

  storage(root, m, x) {
    root.classList.add('tiles'); root.style.setProperty('--n', x.disks.length > 4 ? 3 : Math.min(2, x.disks.length));
    const list = x.disks.map(d => {
      const art = drive(d.kind), c = new Chart([{ key: `d${d.id}r`, color: 'c4', label: 'Read' }, { key: `d${d.id}w`, color: 'c4b', label: 'Write', down: true }], { axis: true, window: 900, bytes: true, floor: 1048576, format: rate }), r = h('b'), w = h('b');
      const vols = d.volumes.map(v => { const M = meter('c4'), b = h('b'); return { l: v.letter, M, b, el: h('div', { class: 'row' }, h('span', { text: [v.letter, v.label].filter(Boolean).join(' ') }), M.el, b) }; });
      const f = specs(y => { const q = y.disks.find(z => z.id === d.id) ?? d; return [['Temperature', temp(q.temp), level(q.kind in { nvme: 1, hdd: 1 } ? q.kind : 'ssd', q.temp)], ['Busy', pct(q.active)], ['Response', q.latency ? q.latency.toFixed(2) + ' ms' : ''], ['Operations', `${num(q.readOps + q.writeOps)} per second`], ['Life left', pct(q.life)], ['Health', q.health], ['Written, lifetime', bytes(q.lifetimeWritten)], ['Read, lifetime', bytes(q.lifetimeRead)], ['Powered on', q.hours ? num(q.hours) + ' h' : ''], ['Media errors', q.mediaErrors != null ? num(q.mediaErrors) : '']]; });
      const el = h('div', { class: 'tile' }, h('header', {}, art.el, h('div', {}, h('h3', { text: d.name }), h('p', { text: [d.bus, d.kind === 'hdd' ? 'hard drive' : '', capacity(d.size)].filter(Boolean).join(' ') })), h('div', { class: 'duo' }, h('div', { class: 'fact2' }, h('span', { text: 'Read' }), r), h('div', { class: 'fact2' }, h('span', { text: 'Write' }), w))), c.el, vols.map(v => v.el), f.el);
      return { el, update(y) { const q = y.disks.find(z => z.id === d.id); if (!q) return; art.update(q); set(r, rate(q.read)); set(w, rate(q.write)); f.update(y); vols.forEach(v => { const z = q.volumes.find(t => t.letter === v.l); if (z) { v.M.set((1 - z.free / z.size) * 100); set(v.b, `${bytes(z.free)} free of ${bytes(z.size, 0)}`); } }); } };
    });
    root.append(...list.map(q => q.el)); return all(list);
  },

  network(root, m, x) {
    const id = primaryNet(x).id, at = y => y.nets.find(n => n.id === id) ?? y.nets[0], p = plot('Traffic', [{ key: `n:${id}:d`, color: 'dn', label: 'Download' }, { key: `n:${id}:u`, color: 'up', label: 'Upload', down: true }], { bytes: true, floor: 131072, format: netRate });
    const facts = specs(y => { const n = at(y); return [['Adapter', n.adapter], ['Connection', n.name], ['Link', link(n.linkSpeed)], ['Address', n.ip], ['IPv6', n.ip6], ['Router', n.gateway], ['Router response', n.gatewayLatency == null ? '' : n.gatewayLatency < 1 ? 'under 1 ms' : num(n.gatewayLatency) + ' ms'], ['Name servers', n.dns], ['Hardware address', n.mac], ['Packet size', n.mtu ? n.mtu + ' bytes' : ''], ['Driver', n.driver]]; });
    const total = specs(y => { const n = at(y); return [['Downloaded', bytes(n.received)], ['Uploaded', bytes(n.sent)], ['Errors', num(n.errors)], ['Dropped packets', num(n.discards)], ['Open TCP connections', num(y.activity.tcpConnections)]]; });
    const more = specs(y => y.nets.filter(n => n.id !== id).map(n => [n.name, `${netRate(n.down)} down, ${netRate(n.up)} up`]));
    root.append(h('div', { class: 'main' }, p.el), h('aside', {}, panel('Connection', facts.el), panel('Since Windows started', total.el), x.nets.length > 1 ? panel('Other adapters', more.el) : ''));
    return y => { const n = at(y); p.set(`${netRate(n.down)} down, ${netRate(n.up)} up`); all([facts, total, more])(y); };
  },

  cooling(root, m, x, ctx) {
    const list = allFans(x); root.classList.add('tiles'); root.style.setProperty('--n', Math.min(4, Math.max(2, Math.ceil(list.length / 2))));
    if (!list.length) { root.append(h('p', { class: 'note', text: 'No fan reports its speed. Restart with full sensors from Settings to read the fans connected to the motherboard.' })); return () => {}; }
    const items = list.map(f => { const svg = s('svg', { viewBox: '-26 -26 52 52', class: 'draw bigfan' }), g = fan(0, 0, 24, 9), b = h('b'), info = h('span'), key = f.key, has = history.series[key], c = has && new Chart([{ key, color: 'c1', label: 'Speed' }], { axis: true, window: 900, floor: 1000, format: v => num(v) }); svg.append(g);
      return { f, el: h('div', { class: 'tile fantile' }, h('header', {}, h('input', { class: 'rename', value: named(f.name), 'aria-label': 'Fan name', title: 'Click to rename', maxlength: 28, onchange: e => { ctx.rename(f.name, e.target.value.trim()); e.target.value = named(f.name); }, onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); } })), svg, h('div', { class: 'speed' }, b, info), c?.el ?? ''), update(y) { const q = allFans(y).find(z => z.name === f.name); if (!q) return; set(b, num(q.value) + ' rpm'); set(info, q.duty != null ? pct(q.duty) + ' power' : ''); css(g.querySelector('.rotor'), 'animation-duration', q.value ? Math.max(.35, 60 / q.value * 12).toFixed(2) + 's' : '0s'); } }; });
    root.append(...items.map(i => i.el)); return all(items);
  },

  processes(root, m, x, ctx) {
    const cols = [['cpu', 'CPU', p => num(p.cpu, 1) + '%'], ['memory', 'Memory', p => bytes(p.memory)], ['io', 'I/O', p => rate(p.io)], ['gpu', 'GPU', p => num(p.gpu, 1) + '%'], ['vram', 'Video memory', p => bytes(p.vram)], ['threads', 'Threads', p => num(p.threads)], ['handles', 'Handles', p => num(p.handles)], ['count', 'Instances', p => num(p.count)]];
    let sort = ctx.sort ?? 'cpu', last = x; const body = h('tbody'), rows = [];
    const heads = cols.map(([k, t]) => h('th', {}, h('button', { text: t, onclick: () => { sort = ctx.sort = k; draw(last); } })));
    root.append(h('div', { class: 'main scroll' }, h('table', { class: 'full' }, h('thead', {}, h('tr', {}, h('th', { text: 'Program' }), heads)), body)));
    function draw(y) { last = y; heads.forEach((q, i) => cols[i][0] === sort ? q.setAttribute('aria-sort', 'descending') : q.removeAttribute('aria-sort')); const list = [...y.activity.top].sort((a, b) => b[sort] - a[sort] || b.memory - a.memory);
      while (rows.length < list.length) { const c = Array.from({ length: cols.length + 1 }, () => h('td')), tr = h('tr', {}, c); rows.push({ c, tr }); body.append(tr); }
      rows.forEach((r, i) => { show(r.tr, i < list.length); if (i >= list.length) return; raw(r.c[0], list[i].name); cols.forEach(([k, , f], j) => { set(r.c[j + 1], f(list[i])); r.c[j + 1].className = list[i][k] < .05 ? 'zero' : ''; }); }); }
    return draw;
  },

  battery(root, m, x) {
    const f = specs(y => { const b = y.battery ?? {}; return [['Charge', pct(b.charge)], ['Power', b.pluggedIn ? 'Plugged in' : 'On battery'], ['Rate', watt(Math.abs(b.rate ?? NaN))], ['Voltage', volt(b.voltage)], ['Wear', pct(b.wear)], ['Time left', b.minutesLeft ? duration(b.minutesLeft * 60) : '']]; }), M = meter('c4');
    root.append(h('div', { class: 'main' }, panel('Charge', M.el, f.el))); return y => { M.set(y.battery?.charge); f.update(y); };
  },

  events(root) {
    const list = h('div', { class: 'log' }); let key; root.append(h('div', { class: 'main scroll' }, list));
    return y => { const k = y.events.map(e => e.time + 'x' + e.count).join(); if (k === key) return; key = k; list.replaceChildren(...(y.events.length ? y.events.map(e => h('article', { 'data-l': e.level === 'Critical' ? 'crit' : 'warn' }, h('time', { text: when(e.time) }), h('b', { text: e.source.replace(/^Microsoft-Windows-/, '') }), h('span', { text: `Event ${e.id}` }), h('span', { text: e.count > 1 ? `${e.count} times` : '' }), h('p', { text: e.message }))) : [h('p', { class: 'note', text: 'No errors in the system log this week.' })])); };
  },

  sensors(root, m, x, ctx) {
    ctx.send('sensors', true);
    const find = h('input', { type: 'search', id: 'find', placeholder: 'temperature, fan, SSD', autocomplete: 'off' }), out = h('div', { class: 'groups' }), known = new Map(), empty = h('p', { class: 'note', text: 'Reading sensors' });
    const units = { Temperature: temp, Voltage: volt, Load: v => num(v, 1) + '%', Control: v => num(v, 0) + '%', Level: v => num(v, 0) + '%', Clock: v => num(v) + ' MHz', Power: v => num(v, 1) + ' W', Fan: v => num(v) + ' rpm', Data: v => num(v, 1) + ' GB', SmallData: v => num(v) + ' MB', Throughput: rate, Current: v => num(v, 2) + ' A', Energy: v => num(v) + ' mWh', Timing: v => num(v, 1) + ' ns' };
    const filter = () => { const q = find.value.trim().toLowerCase(); for (const g of known.values()) { let any = false; for (const r of g.rows.values()) { const on = !q || r.text.includes(q); show(r.tr, on); any ||= on; } show(g.el, any); } }; find.addEventListener('input', filter);
    root.append(h('div', { class: 'main scroll' }, h('div', { class: 'finder' }, h('label', { for: 'find', text: 'Filter' }), find), empty, out));
    return y => { if (!y.sensors) return; show(empty, false); let grew = false; const seen = {};
      for (const q of y.sensors) { let g = known.get(q.hardware); if (!g) { const body = h('tbody'); g = { body, rows: new Map(), el: h('section', {}, h('h3', { text: q.hardware }), h('table', { class: 'full' }, h('thead', {}, h('tr', {}, ['Sensor', 'Type', 'Now', 'Lowest', 'Highest'].map(t => h('th', { text: t })))), body)) }; known.set(q.hardware, g); out.append(g.el); }
        const base = q.hardware + q.type + q.name, k = base + (seen[base] = (seen[base] ?? 0) + 1); let r = g.rows.get(k); if (!r) { const c = Array.from({ length: 5 }, () => h('td')); r = { c, tr: h('tr', {}, c), text: `${q.hardware} ${q.type} ${q.name}`.toLowerCase() }; g.rows.set(k, r); g.body.append(r.tr); grew = true; }
        const f = units[q.type] ?? (v => num(v, 2)); [q.name, q.type.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(), f(q.value), f(q.min), f(q.max)].forEach((t, i) => set(r.c[i], t)); }
      if (grew) filter(); };
  },
};
function getOpacity(el) { return el.style.opacity; }
