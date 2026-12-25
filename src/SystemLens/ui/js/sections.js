import { h, s, set, raw, named, attr, css, show, num, pct, temp, watt, ghz, volt, bytes, capacity, rate, netRate, link, split, level, duration } from './util.js';
import { Chart } from './chart.js';
import { chip, dimms, card, drive, board, fan } from './drawings.js';

const fact = (label, cls = '') => { const b = h('b'), el = h('div', { class: 'fact2 ' + cls }, h('span', { text: label }), b); return { el, b, set(v, lv = '') { set(b, v); attr(b, 'data-level', lv); show(el, v !== '–'); } }; };
const hero = () => { const v = h('span'), u = h('small'), el = h('div', { class: 'hero' }, v, u); return { el, set(text, unit) { set(v, text); set(u, unit); } }; };
export const meter = c => { const i = h('i'), el = h('div', { class: 'meter', style: `--k:var(--${c})` }, i); return { el, set(v) { css(i, '--v', Math.max(0, Math.min(100, v || 0)).toFixed(1)); } }; };
const big = (el, text) => { const [v, u] = split(text); if (el.__t !== text) { el.__t = text; el.replaceChildren(v, h('small', { text: u })); } };
const percent = v => Math.round(v) + '%';
export const discrete = x => x.gpus.find(g => !g.integrated) ?? x.gpus[0];
const short = n => { const t = n.replace(/\s*fan\s*/i, ' ').trim(); return !t || t[0] === '#' ? n : t; };
export const primaryNet = x => x.nets.find(n => n.primary) ?? x.nets.find(n => n.physical) ?? x.nets[0];
export const allFans = x => [...x.board.fans.map(f => ({ ...f, key: 'f:' + f.name, duty: x.board.fanDuty.find(d => d.name === f.name)?.value })), ...x.gpus.flatMap((g, n) => g.fans.map((f, i) => ({ ...f, key: `g${n}F${i}`, name: g.fans.length > 1 ? `Graphics ${i + 1}` : 'Graphics', duty: g.fanDuty[i]?.value })))];

// weight: share of column height. col: where it prefers to sit. min: smallest height that still reads well.
export const SECTIONS = [
  { id: 'cpu', title: 'Processor', weight: 3.5, col: 0, build(root, m) {
    const H = hero(), T = fact('Temperature'), C = fact('Clock'), P = fact('Power'), V = fact('Core voltage', 'opt'), chart = new Chart([{ key: 'cpu', color: 'c1', label: 'Load' }], { max: 100, format: percent }), die = chip(m.cpuCores || 1, m.cpuThreads);
    root.append(h('div', { class: 'head' }, H.el, h('div', { class: 'facts' }, T.el, C.el, P.el, V.el)), chart.el, die.el);
    return x => { const c = x.cpu; H.set(num(c.load), '%'); T.set(temp(c.temp), level('cpu', c.temp)); C.set(ghz(c.clock)); P.set(watt(c.power)); V.set(volt(c.voltage)); die.update(c); };
  }, sub: m => m.cpuName },

  { id: 'memory', title: 'Memory', weight: 2, col: 0, build(root, m) {
    const H = hero(), A = fact('Available'), K = fact('Cached'), C = fact('Committed'), chart = new Chart([{ key: 'mem', color: 'c2', label: 'In use' }], { max: 100, format: percent }), sticks = dimms(m);
    root.append(h('div', { class: 'head' }, H.el, h('div', { class: 'facts' }, A.el, K.el, C.el)), chart.el, sticks.el);
    return x => { const q = x.memory; H.set(...split(bytes(q.used, 1))); A.set(bytes(q.available)); K.set(bytes(q.cached)); C.set(`${bytes(q.commit)}`); sticks.update(q); };
  }, sub: m => m.dimms.length ? `${bytes(m.dimms.reduce((a, d) => a + d.size, 0), 0)} ${m.dimms[0].type}${m.dimms[0].speed ? ' at ' + m.dimms[0].speed + ' MT/s' : ''}` : '' },

  { id: 'processes', title: 'Processes', weight: 2.7, col: 0, build(root, m, ctx) {
    const cols = [['cpu', 'CPU'], ['memory', 'Memory'], ['io', 'I/O'], ['gpu', 'GPU']]; let sort = ctx.sort ?? 'cpu', last;
    const heads = cols.map(([k, t]) => h('th', { 'aria-sort': k === sort ? 'descending' : null }, h('button', { text: t, 'aria-label': `Sort by ${t}`, onclick: e => { e.stopPropagation(); sort = ctx.sort = k; heads.forEach((q, i) => cols[i][0] === k ? q.setAttribute('aria-sort', 'descending') : q.removeAttribute('aria-sort')); draw(last); } })));
    const body = h('tbody'); root.append(h('div', { class: 'procs' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Program' }), heads)), body)));
    const rows = [];
    function draw(x) {
      const list = [...x.activity.top].sort((a, b) => b[sort] - a[sort] || b.memory - a.memory), n = Math.min(list.length, Math.max(3, Math.floor((root.clientHeight - 76) / 25))), top = Math.max(list[0]?.[sort] || 0, sort === 'cpu' || sort === 'gpu' ? 25 : 1);
      while (rows.length < n) { const c = Array.from({ length: 5 }, () => h('td')), nm = h('span'), k = h('small'), bar = h('i'); c[0].append(nm, k, bar); rows.push({ c, nm, k, bar, tr: h('tr', {}, c) }); body.append(rows.at(-1).tr); }
      rows.forEach((r, i) => { show(r.tr, i < n); const p = list[i]; if (i >= n) return; raw(r.nm, p.name); set(r.k, p.count > 1 ? String(p.count) : ''); css(r.bar, 'width', (p[sort] / top * 100).toFixed(1) + '%');
        [num(p.cpu, 1) + '%', bytes(p.memory), rate(p.io), num(p.gpu, 0) + '%'].forEach((t, j) => { set(r.c[j + 1], t); r.c[j + 1].className = [p.cpu, p.memory, p.io, p.gpu][j] < .05 ? 'zero' : ''; }); });
    }
    return x => draw(last = x);
  }, sub: (m, x) => `${num(x.activity.processes)} running, ${num(x.activity.threads)} threads` },

  { id: 'board', title: 'Motherboard', weight: 5, col: 1, bare: true, build(root, m, ctx, x) { const b = board(m, x); root.append(b.el); return b.update; },
    sub: m => [m.boardMaker, m.boardModel].filter(Boolean).join(' ') || [m.systemMaker, m.systemModel].join(' ') },

  { id: 'storage', title: 'Storage', weight: x => .8 + .6 * Math.min(6, x.disks.length), col: 1, available: x => x.disks.length > 0, build(root, m, ctx, x) {
    const rows = x.disks.map(d => {
      const art = drive(d.kind), M = meter('c4'), small = h('small'), r = h('b'), w = h('b'), t = h('div', { class: 't' });
      const chart = new Chart([{ key: `d${d.id}r`, color: 'c4', label: 'Read' }, { key: `d${d.id}w`, color: 'c4b', label: 'Write', down: true }], { bytes: true, floor: 1048576, format: rate });
      const el = h('div', { class: 'disk' }, art.el, h('div', { class: 'name' }, h('p', { text: d.name }), M.el, small), chart.el, h('div', { class: 'io2' }, h('div', {}, 'Read', r), h('div', {}, 'Write', w)), t);
      return { id: d.id, el, update(q) { art.update(q); const size = q.volumes.reduce((a, v) => a + v.size, 0), free = q.volumes.reduce((a, v) => a + v.free, 0); M.set(size ? (1 - free / size) * 100 : 0); set(small, q.volumes.length ? `${q.volumes.map(v => v.letter).join(' ')}  ${bytes(free)} free of ${bytes(size, 0)}` : `${capacity(q.size)}, no drive letter`); set(r, rate(q.read)); set(w, rate(q.write)); set(t, temp(q.temp)); attr(t, 'data-level', level(q.kind in { nvme: 1, hdd: 1 } ? q.kind : 'ssd', q.temp)); } };
    });
    root.append(h('div', { class: 'disks' }, rows.map(r => r.el)));
    return y => rows.forEach(r => { const d = y.disks.find(q => q.id === r.id); if (d) r.update(d); });
  }, shape: x => x.disks.map(d => d.id).join(), sub: (m, x) => `${rate(x.disks.reduce((a, d) => a + d.read, 0))} read, ${rate(x.disks.reduce((a, d) => a + d.write, 0))} write` },

  { id: 'gpu', title: 'Graphics', weight: 3.5, col: 2, available: x => x.gpus.length > 0, build(root, m, ctx, x) {
    const g0 = discrete(x), k = x.gpus.indexOf(g0), H = hero(), T = fact('Temperature'), S = fact('Hot spot'), C = fact('Clock'), P = fact('Power'), M = meter('c3'), vt = h('b'), art = card(g0.fans.length === 1 ? 3 : g0.fans.length, g0.integrated);
    const chart = new Chart([{ key: `g${k}`, color: 'c3', label: 'Load' }], { max: 100, format: percent }), vram = h('div', { class: 'row' }, h('span', { text: 'Video memory' }), M.el, vt);
    root.append(h('div', { class: 'head' }, H.el, h('div', { class: 'facts' }, T.el, S.el, C.el, P.el)), chart.el, vram, art?.el ?? '');
    return y => { const g = y.gpus.find(q => q.id === g0.id) ?? y.gpus[0]; if (!g) return; H.set(num(g.load), '%'); T.set(temp(g.temp), level('gpu', g.temp)); S.set(temp(g.hotSpot), level('hot', g.hotSpot)); C.set(ghz(g.clock)); P.set(watt(g.power)); art?.update(g);
      show(vram, g.vramUsed != null); M.set(g.vramUsed / g.vramTotal * 100); set(vt, g.vramTotal ? `${bytes(g.vramUsed)} of ${bytes(g.vramTotal, 0)}` : bytes(g.vramUsed)); };
  }, shape: x => x.gpus.map(g => g.id).join(), sub: (m, x) => (x.game?.fps ? `${num(x.game.fps)} FPS, ` : '') + (discrete(x)?.name ?? '') },

  { id: 'network', title: 'Network', weight: 1.9, col: 2, available: x => x.nets.length > 0, build(root, m, ctx, x) {
    const n0 = primaryNet(x), d = h('b'), u = h('b'), l = h('b'), lat = h('span');
    const chart = new Chart([{ key: `n:${n0.id}:d`, color: 'dn', label: 'Download' }, { key: `n:${n0.id}:u`, color: 'up', label: 'Upload', down: true }], { bytes: true, max: n0.linkSpeed / 8 || undefined, floor: 131072, format: netRate });   // the full height is the speed of the link
    root.append(h('div', { class: 'duo' }, h('div', { class: 'fact2' }, h('span', { text: 'Download' }), d), h('div', { class: 'fact2' }, h('span', { text: 'Upload' }), u), h('div', { class: 'fact2 right' }, lat, l)), chart.el);
    return y => { const n = y.nets.find(q => q.id === n0.id); if (!n) return; big(d, netRate(n.down)); big(u, netRate(n.up)); set(l, link(n.linkSpeed)); set(lat, n.gatewayLatency != null ? `Router ${n.gatewayLatency < 1 ? 'under 1' : Math.round(n.gatewayLatency)} ms` : 'Link'); };
  }, shape: x => primaryNet(x)?.id + x.nets.length, sub: (m, x) => primaryNet(x)?.adapter ?? '' },

  { id: 'cooling', title: 'Cooling', weight: x => allFans(x).length > 5 ? 2.2 : 1.6, col: 2, available: (x, m) => allFans(x).length > 0 || !m.elevated, build(root, m, ctx, x) {
    const list = allFans(x), hint = m.elevated ? null : h('div', { class: 'note' }, h('p', { text: 'Processor temperature, case fans and voltages need administrator access.' }), h('button', { class: 'btn', text: 'Restart with full sensors', onclick: e => { e.stopPropagation(); ctx.send('elevate'); } }));
    const items = list.slice(0, 8).map(f => { const svg = s('svg', { viewBox: '-26 -26 52 52', class: 'draw' }), g = fan(0, 0, 19, 9), arc = s('circle', { r: 23, class: 'arc', transform: 'rotate(-90)', pathLength: 100, 'stroke-dasharray': '0 100' }); g.prepend(s('circle', { r: 23, class: 'track' })); g.append(arc); svg.append(g); const b = h('b'), nm = h('span', { text: short(named(f.name)), title: named(f.name) }); return { name: f.name, el: h('div', { class: 'fanbox' }, svg, b, nm), b, arc, peak: 1200 }; });
    root.append(h('div', { class: 'coolrow' }, items.length ? h('div', { class: 'fans' }, items.map(i => i.el)) : '', hint ?? ''));
    return y => { const now = allFans(y); items.forEach(i => { const f = now.find(q => q.name === i.name); if (!f) return; i.peak = Math.max(i.peak, f.max ?? 0, f.value); const v = f.duty ?? f.value / i.peak * 100; set(i.b, f.value ? num(f.value) + ' rpm' : 'Stopped'); attr(i.arc, 'stroke-dasharray', `${Math.max(0, Math.min(100, v)).toFixed(0)} 100`); attr(i.arc, 'opacity', f.value ? 1 : 0); }); };
  }, shape: x => allFans(x).map(f => f.name).join(), sub: (m, x) => allFans(x).length === 1 ? '1 fan' : allFans(x).length ? `${allFans(x).length} fans` : '' },

  { id: 'battery', title: 'Battery', weight: 1.2, col: 2, available: x => !!x.battery, build(root) {
    const H = hero(), R = fact('Rate'), L = fact('Time left'), W = fact('Wear'), M = meter('c4'); root.append(h('div', { class: 'head' }, H.el, h('div', { class: 'facts' }, R.el, L.el, W.el)), M.el);
    return x => { const b = x.battery; if (!b) return; H.set(num(b.charge), '%'); R.set(watt(Math.abs(b.rate ?? NaN))); L.set(b.minutesLeft ? duration(b.minutesLeft * 60) : '–'); W.set(pct(b.wear)); M.set(b.charge); };
  }, sub: (m, x) => x.battery?.pluggedIn ? 'Plugged in' : 'On battery' },

  { id: 'events', title: 'Windows events', weight: 1.4, col: 2, build(root) {
    const list = h('div', { class: 'events' }); let key; root.append(list);
    return x => { const n = Math.max(2, Math.floor((root.clientHeight - 52) / 26)), k = n + '|' + x.events.map(e => e.time + 'x' + e.count).join(); if (k === key) return; key = k;
      list.replaceChildren(...(x.events.length ? x.events.slice(0, n).map(e => h('div', { class: 'event', 'data-l': e.level === 'Critical' ? 'crit' : 'warn', title: e.message }, h('time', { text: when(e.time) }), h('p', { text: `${e.source.replace(/^Microsoft-Windows-/, '')}: ${e.message}` }), e.count > 1 ? h('span', { text: `${e.count} times` }) : null)) : [h('p', { class: 'note', text: 'No errors in the system log this week.' })])); };
  }, sub: (m, x) => x.events.length ? `${num(x.events.reduce((a, e) => a + e.count, 0))} errors this week` : '' },
];
export function when(t) { const d = new Date(t), days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5), hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }); return days <= 0 ? `Today ${hm}` : days === 1 ? `Yesterday ${hm}` : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${hm}`; }
