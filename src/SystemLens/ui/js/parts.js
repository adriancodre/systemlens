// The part behind each section, as a flat outline seen from the front. They only say what the figures beside them are about,
// so they stay gray, thin and still; only the fan of the cooler turns, slowly, as its real one does. A little color fills one piece of each, from empty at 0 % to full at 100 %.
import { h, s, set, css, attr, temp, volt, level, named as nameOf } from './util.js';
import { cores as past } from './chart.js';

const clamp = v => Math.max(0, Math.min(1, v || 0));
const rect = (x, y, width, height, cls, rx = 1) => s('rect', { x, y, width, height, rx, class: cls });
const circle = (cx, cy, r, cls) => s('circle', { cx, cy, r, class: cls });
const path = (d, cls) => s('path', { d, class: cls });
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const sheet = (w, h, ...els) => s('svg', { viewBox: `-1 -1 ${w + 2} ${h + 2}`, class: 'part draw', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet' }, els);
/** Lights the first part of a row of cells; the last lit one is partly on. */
const light = (cells, share) => cells.forEach((c, i) => css(c, 'fill-opacity', clamp(share * cells.length - i).toFixed(2)));

/** Close to gray at rest, the full color of the palette when flat out. */
const heat = (el, v) => css(el, '--heat', Math.round(15 + clamp(v / 100) * 85) + '%');

/** Tower cooler on its processor. The cooler is about cooling only: figure, fins and turning all follow the fan. The bar in the processor is its load. */
export function cooler() {
  const fins = row(11, i => rect(0, 84 - i * 8.4, 128, 4.6, 'lit air'));
  const blades = row(7, i => { const a = i * Math.PI * 2 / 7, p = (t, r) => `${(64 + Math.cos(t) * r).toFixed(1)} ${(44 + Math.sin(t) * r).toFixed(1)}`; return `M${p(a, 8)}Q${p(a + .15, 21)} ${p(a + .75, 31)}`; }).join('');
  const rotor = s('svg', { viewBox: '27 7 74 74', class: 'rotor' }, circle(64, 44, 36, 'over'), path(blades)), hub = circle(64, 44, 8, 'over'), duty = s('text', { x: 64, y: 48.2, class: 'mid duty' });
  // Turned by hand, 3 degrees at a time: an endless animation redraws the whole screen 60 times a second, even behind a page and even after its
  // element is gone, and that cost more than everything else here together. This one stops when nobody sees it; the next reading starts it again.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let pace = 0, timer = 0, angle = 0;
  function turn() {
    if (!pace || document.hidden || !rotor.isConnected || rotor.closest('.away')) { timer = 0; return; }
    rotor.style.transform = `rotate(${angle = (angle + 3) % 360}deg)`; timer = setTimeout(turn, 25 / pace);
  }
  const bar = rect(20, 113, 0, 12, 'fillbar', .5);
  // The fan is a layer of its own between two sheets: turning it then costs the page nothing, inside one drawing it repaints every frame.
  const back = sheet(128, 135, fins, path('M40 91V100M52 91V100M76 91V100M88 91V100'), rect(34, 100, 60, 5, 'line'), rect(14, 107, 100, 24, 'line', 2), bar, path(row(11, i => `M${24 + i * 8} 131V135`).join('') + 'M4 135H124')), front = sheet(128, 135, hub, duty), el = h('div', { class: 'part draw cool', 'aria-hidden': 'true' }, h('div', {}, back, rotor, front));
  for (const q of [back, front]) q.setAttribute('class', 'face');
  return { el, update(load, fan) {
    const p = fan?.duty; light(fins, (p ?? 0) / 100); attr(bar, 'width', (clamp(load / 100) * 88).toFixed(1)); heat(el, load);
    set(duty, p == null ? '' : Math.round(p) + '%'); attr(hub, 'r', p == null ? 8 : 17);
    pace = fan?.value > 0 ? Math.max(.15, Math.min(1, (p ?? fan.value / 20) / 100)) : 0;   // one turn in 3 s at 100 %; a stopped fan stands still
    if (pace && !timer && !still) turn();
  } };
}

/** Graphics card, fans to the front. */
export function card() {
  const bar = row(14, i => rect(17 + i * 11.7, 9, 9, 5, 'lit'));
  const el = sheet(186, 92, path('M3 0V92M3 6H0'), rect(8, 2, 178, 74, 'line', 6), bar, [39, 97, 155].map(x => [circle(x, 45, 24), circle(x, 45, 6)]), path('M30 76V86H42V76M47 76V86H86V76'));
  return { el, update(load) { light(bar, load / 100); heat(el, load); } };
}

/** Graphics built into the processor, and the processor of a laptop. */
export function chip(cols, rows) {
  const w = 60 / cols, h = 60 / rows, cells = row(cols * rows, i => rect(20 + i % cols * w + 2, 20 + (rows - 1 - Math.floor(i / cols)) * h + 2, w - 4, h - 4, 'lit'));
  const pins = row(6, i => { const q = 25 + i * 10; return `M${q} 0V6M${q} 94V100M0 ${q}H6M94 ${q}H100`; }).join('');
  const el = sheet(100, 100, path(pins), rect(6, 6, 88, 88, 'line', 5), rect(18, 18, 64, 64, 'line', 2), cells);
  return { el, update(load) { light(cells, load / 100); heat(el, load); } };
}

/** The memory sticks that are fitted. They fill together, as interleaved memory does. */
export function sticks(count) {
  const n = Math.max(1, Math.min(8, count)), two = n > 4, per = two ? 4 : 8, w = two ? 84 : 176, all = [], lines = [];
  for (let i = 0; i < n; i++) {
    const x = two ? i % 2 * 92 : 0, y = (two ? Math.floor(i / 2) : i) * 46;
    lines.push(path(`M${x + 2} ${y}H${x + w - 2}Q${x + w} ${y} ${x + w} ${y + 2}V${y + 32}H${x + w * .54 + 5}V${y + 28}H${x + w * .54}V${y + 32}H${x}V${y + 2}Q${x} ${y} ${x + 2} ${y}Z`));
    all.push(row(per, k => rect(x + 7 + k * (w - 11) / per, y + 7, (w - 11) / per - 4, 15, 'lit')));
  }
  const cells = all[0].flatMap((_, k) => all.map(r => r[k]));
  return { el: sheet(176, (two ? Math.ceil(n / 2) : n) * 46 - 14, lines, cells), update: m => light(cells, m.used / m.total) };
}

/** Network card. Two rows fill with the share of the link in use, download above upload; without a cable it has antennas. */
export function adapter(wireless) {
  const down = row(8, i => rect(63 + i * 12, 37, 9, 9, 'lit dn')), up = row(8, i => rect(63 + i * 12, 54, 9, 9, 'lit up'));
  const port = wireless ? [path('M16 14V-14M28 14V-14' + [10, 19, 28].map(r => `M${22 - r * .72} ${-14 - r * .7}A${r} ${r} 0 0 1 ${22 + r * .72} ${-14 - r * .7}`).join(''))] : [rect(12, 28, 37, 42, 'line', 2), path('M17 35H44V53H38V58H34V63H27V58H23V53H17Z'), path(row(6, i => `M${21 + i * 3.8} 35V42`).join(''))];
  const el = sheet(170, 100, path('M3 2V100M3 8H0'), rect(8, 14, 162, 72, 'line', 5), rect(57, 31, 105, 38, 'line', 3), down, up, path('M60 86V96H72V86M77 86V96H104V86'), port);
  if (wireless) el.setAttribute('viewBox', '-1 -44 172 146');
  return { el, update(n) {
    const share = v => n.linkSpeed ? v * 8 / n.linkSpeed : 0; light(down, share(n.down)); light(up, share(n.up));
  } };
}

/** Motherboard in plan. Processor, memory, graphics card and drives fill in the color of their section; readings sit on the part they belong to. */
export function mainboard(info, snap) {
  const slots = Math.min(8, info.dimmSlots || info.dimms.length || 2), used = Math.min(slots, info.dimms.length || slots), step = 34 / slots, spread = slots >= used * 2, w = Math.min(6, step - 2);
  const cpu = rect(43, 27, 30, 30, 'lit c1 fill'), ram = row(used, i => rect(100 + (spread ? i * 2 + 1 : i) * step, 16, w, 62, 'lit c2 fill')), gpu = snap.gpus.some(g => !g.integrated) ? row(12, i => rect(21 + i * 8.6, 111, 6.4, 6, 'lit c3')) : [];
  const flash = snap.disks.filter(d => d.kind === 'nvme').slice(0, 2).map((d, i) => { const y = [82, 130][i]; return { id: d.id, cells: row(3, k => rect(28 + k * 15, y + 4, 12, 6, 'lit c4')), slot: rect(24, y, 52, 14, 'line'), y }; });
  const text = (x, y, cls = '') => s('text', { x, y, class: 'more ' + cls }), find = re => snap.board.temps.find(t => re.test(nameOf(t.name)))?.name;
  const vrm = find(/vrm|mos/i), hub = find(/chipset|pch/i), tV = text(58, 11, 'mid'), tH = text(116, 163, 'mid'), tC = text(58, 77, 'mid'), tD = flash.map(f => text(81, f.y + 10)), tR = text(12, 178);
  const el = sheet(146, 186, rect(0, 0, 146, 186, 'line', 6), path('M0 14H12V34H0M0 40H12V52H0M0 58H12V74H0'), rect(34, 18, 48, 48, 'line', 2), rect(43, 27, 30, 30, 'line'), cpu, row(slots, i => rect(100 + i * step, 16, w, 62, 'line')), ram, flash.map(f => [f.slot, f.cells]), gpu.length ? [rect(14, 104, 116, 20, 'line', 3), gpu] : null, path('M24 154H76'), rect(101, 145, 30, 30, 'line', 3), tV, tH, tC, tD, tR);
  const rails = [/^\+?12\s?v/i, /^\+?5\s?v$/i, /^\+?3[.,]3\s?v/i].map(re => snap.board.voltages.find(v => re.test(v.name))?.name).filter(Boolean);
  return { el, update(x) {
    const G = x.gpus.find(g => !g.integrated), up = v => `scaleY(${clamp(v).toFixed(3)})`, reading = (el, kind, v) => { set(el, v == null ? '' : temp(v)); attr(el, 'data-level', level(kind, v)); }, of = name => x.board.temps.find(t => name && t.name === name)?.value;
    css(cpu, 'transform', up(x.cpu.load / 100)); ram.forEach(r => css(r, 'transform', up(x.memory.used / x.memory.total))); light(gpu, (G?.load ?? 0) / 100); heat(cpu, x.cpu.load); gpu.forEach(c => heat(c, G?.load));
    flash.forEach((f, i) => { const d = x.disks.find(q => q.id === f.id); light(f.cells, (d?.active ?? 0) / 100); reading(tD[i], 'nvme', d?.temp); });
    reading(tV, 'vrm', of(vrm)); if (vrm && tV.textContent) set(tV, 'VRM ' + temp(of(vrm))); reading(tH, 'board', of(hub)); set(tC, x.cpu.voltage ? volt(x.cpu.voltage) : ''); set(tR, rails.map(n => { const v = x.board.voltages.find(q => q.name === n)?.value; return v ? v.toFixed(v > 9 ? 1 : 2) + ' V' : ''; }).join('   '));
  }, named: [vrm, hub] };
}

/** One small area for every core, the last minute, always from 0 to 100 %. */
export function cores(n) {
  const cols = n <= 8 ? n : Math.ceil(n / (n <= 24 ? 2 : 4)), boxes = row(n, () => { const area = s('path', { class: 'area' }); return { area, el: s('svg', { viewBox: '0 0 59 100', preserveAspectRatio: 'none', class: 'draw' }, area, s('path', { d: 'M0 0H59V100H0Z', class: 'frame' })) }; });
  return { el: h('div', { class: 'cores more', style: `--n:${cols}` }, boxes.map(b => b.el)), update() {
    const list = past.slice(-60), x0 = 60 - list.length;
    boxes.forEach((b, i) => heat(b.el, list.at(-1)?.[i])); boxes.forEach((b, i) => attr(b.area, 'd', list.length ? `M${x0} 100` + list.map((c, k) => `L${x0 + k} ${(100 - clamp(c[i] / 100) * 100).toFixed(0)}`).join('') + 'V100Z' : 'M0 0'));
  } };
}

/** A drive in the shape it has: a flash stick, a flat box or a hard disk with its platter. */
export function drive(kind) {
  const cells = kind === 'nvme' ? row(4, i => rect(32 + i * 12.5, 8, 9, 12, 'lit')) : kind === 'hdd' ? row(4, i => rect(53, 34 - i * 9, 6, 6, 'lit')) : row(4, i => rect(9 + i * 12.5, 16, 9.5, 16, 'lit'));
  const el = kind === 'nvme' ? sheet(88, 28, path('M4 0H88V10A4 4 0 0 0 88 18V28H4V20H0V8H4Z'), rect(12, 9, 14, 10, 'line'), cells) : kind === 'hdd' ? sheet(66, 48, rect(0, 0, 66, 48, 'line', 4), cells, circle(26, 24, 17), circle(26, 24, 4), path('M44 41L33 31')) : sheet(66, 48, rect(0, 0, 66, 48, 'line', 4), cells);
  return { el, update: d => light(cells, d.active / 100) };
}

export function battery() {
  const cells = row(10, i => rect(7 + i * 12, 7, 9, 46, 'lit'));
  return { el: sheet(140, 60, rect(0, 0, 131, 60, 'line', 7), path('M131 20H136Q140 20 140 24V36Q140 40 136 40H131'), cells), update: b => light(cells, b.charge / 100) };
}
