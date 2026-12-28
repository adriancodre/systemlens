// The companion view: a few very large figures that can be read from the side, without leaning in.
// Everything it leaves out is one click away in the detailed view of each section.
import { h, s, set, raw, named, nameless, attr, css, show, num, temp, bytes, rate, netRate, split, level, boardKind } from './util.js';
import { Chart, highest } from './chart.js';
import { fan } from './drawings.js';
import * as parts from './parts.js';
import { discrete, primaryNet, allFans, meter, when } from './sections.js';

/** Sections that start hidden here, because they are not worth a glance every minute. */
export const QUIET = ['processes', 'cooling', 'events'];

const percent = v => Math.round(v) + '%';
const figure = cls => { const v = h('span'), u = h('small'), el = h('div', { class: cls }, v, u); return { el, set(text, lv = '') { const [a, b] = text.endsWith('%') ? [text.slice(0, -1), '%'] : split(text); set(v, a); set(u, b); attr(el, 'data-level', lv); show(el, text !== '–'); } }; };
const arrow = down => s('svg', { viewBox: '0 0 24 24', class: 'arrow', 'aria-hidden': 'true' }, s('path', { d: down ? 'M12 3v17M5 13l7 7 7-7' : 'M12 21V4M5 11l7-7 7 7' }));

/** The program behind the figure, when one stands out. */
function who(root, key, format, least) {
  const name = h('span'), value = h('b'), el = h('div', { class: 'who more' }, name, value); root.append(el);
  return x => { const p = x.activity.top.reduce((a, b) => (b[key] ?? 0) > (a?.[key] ?? 0) ? b : a, null), on = p && p[key] >= least; show(el, !!on); if (on) { raw(name, p.name); set(value, format(p[key])); } };
}

/** Speed of the fan that cools the part, under its drawing. */
function spin(root) { const el = h('div', { class: 'spinrate more' }); root.append(el); return v => { show(el, v != null); if (v != null) set(el, v > 0 ? num(v) + ' rpm' : 'Fan stopped'); }; }
/** The highest frequency the memory of a card has shown. No sensor tells the limit, so it is learned and kept. */
const fastest = {};
function limit(id, clock) { const key = 'memClock ' + id; fastest[id] ??= +localStorage.getItem(key) || 0; if (clock > fastest[id]) localStorage.setItem(key, fastest[id] = clock); return fastest[id]; }
/** How full the memory of the graphics card is, and how fast it runs: at rest it slows down to almost nothing. Orange above 90 % of either, red at the highest frequency. */
function vram(root) {
  const used = h('b'), pace = h('span'), el = h('div', { class: 'vram more' }, h('span', { text: 'VRAM' }), used, pace); root.append(el);
  return g => {
    show(el, g.vramUsed != null && g.vramTotal > 0); raw(used, `${(g.vramUsed / 2 ** 30).toFixed(1)} / ${Math.round(g.vramTotal / 2 ** 30)} GB`); attr(used, 'data-level', g.vramUsed / g.vramTotal > .9 ? 'warn' : '');
    const v = g.memClock, top = v == null ? 0 : limit(g.id, v), share = top >= 1000 ? v / top : 0;   // before it has run fast once, nothing can be said
    raw(pace, v == null ? '' : num(v) + ' MHz'); attr(pace, 'data-level', share >= .99 ? 'crit' : share > .9 ? 'warn' : '');
  };
}
/** The board may not say which fan is on the processor. Then a name given by the user decides. */
export const cpuFan = x => { const f = x.board.fans.find(q => /cpu|processor/i.test(named(q.name))); return f && { value: f.value, duty: x.board.fanDuty.find(d => d.name === f.name)?.value }; };

function load(root, series, c, part) {
  const L = figure('huge'), T = figure('large'), top = h('span', { class: 'peak more' }), chart = new Chart([{ key: series, color: c, label: 'Load' }], { max: 100, format: percent, plain: true });
  T.el.append(top); root.append(h('div', { class: 'read' }, L.el, T.el), chart.el, part.el);
  return (value, t, kind) => { L.set(num(value) + '%'); T.set(temp(t), level(kind, t)); const most = highest(series + 'T'); set(top, most != null && most - t >= 2 ? 'max ' + temp(most) : ''); return value; };
}

export const volumes = x => {
  const all = [...new Map(x.disks.flatMap(d => d.volumes).filter(v => v.size).map(v => [v.letter, v])).values()].sort((a, b) => a.letter.localeCompare(b.letter));
  x.disks.forEach(d => d.volumes.forEach(v => { v.disk = d; }));
  return all.length <= 6 ? all : [...all].sort((a, b) => a.free / a.size - b.free / b.size).slice(0, 6).sort((a, b) => a.letter.localeCompare(b.letter));
};

export const GLANCE = {
  cpu(root, m, ctx, x) {
    const part = m.laptop ? parts.chip(...(m.cpuCores > 8 ? [4, 4] : m.cpuCores > 4 ? [4, 2] : [2, 2])) : parts.cooler(), up = load(root, 'cpu', 'c1', part), grid = parts.cores(Math.min(64, Math.ceil(x.cpu.threads.length / Math.max(1, Math.round(x.cpu.threads.length / (m.cpuCores || 1)))))); root.append(grid.el); const by = who(root, 'cpu', percent, 2), rpm = spin(root);
    return y => { const fan = cpuFan(y); part.update(up(y.cpu.load, y.cpu.temp, 'cpu'), fan); grid.update(); by(y); rpm(fan?.value); };
  },

  gpu(root, m, ctx, x) { const g0 = discrete(x), id = g0.id, part = g0.integrated ? parts.chip(4, 4) : parts.card(), up = load(root, `g${x.gpus.indexOf(g0)}`, 'c3', part), own = vram(root), by = who(root, 'gpu', percent, 3), rpm = spin(root), F = figure('large'), low = h('div'), game = h('div'), cover = h('span', { class: 'cover' }), show1 = h('button', { class: 'fps', 'aria-label': 'Open the page of the game', onclick: e => { e.stopPropagation(); ctx.open('game'); }, onkeydown: e => e.stopPropagation() }, cover, h('span', { class: 'rate' }, F.el, low, game)); let pic; root.append(show1); return y => { const p = y.game; root.classList.toggle('playing', !!p); if (p) { const c = ctx.art(p)?.cover ?? null; if (c !== pic) { pic = c; cover.replaceChildren(...(c ? [h('img', { src: c, alt: '', draggable: 'false', onerror: e => e.target.remove() })] : [])); } F.set(p.fps ? num(p.fps) + ' FPS' : '–'); set(low, p.low ? `1% low ${num(p.low)}` : ''); raw(game, p.name); } const g = y.gpus.find(q => q.id === id); if (!g) return; part.update(up(g.load, g.temp, 'gpu')); own(g); by(y); rpm(g.fans[0]?.value); }; },

  memory(root, m) {
    const P = figure('huge'), U = figure('large'), chart = new Chart([{ key: 'mem', color: 'c2', label: 'In use' }], { max: 100, format: percent, plain: true }), sticks = parts.sticks(m.dimms.length || 1); root.append(h('div', { class: 'read' }, P.el, U.el), chart.el, sticks.el); const by = who(root, 'memory', v => bytes(v), 1);
    return x => { const q = x.memory, p = q.used / q.total * 100; P.set(num(p) + '%', p > 93 ? 'warn' : ''); U.set(bytes(q.used)); sticks.update(q); by(x); };
  },

  network(root, m, ctx, x) {
    const id = primaryNet(x).id, D = figure('big2'), U = figure('big2'), part = parts.adapter(primaryNet(x).kind === 'wifi');
    const chart = new Chart([{ key: `n:${id}:d`, color: 'dn', label: 'Download' }, { key: `n:${id}:u`, color: 'up', label: 'Upload', down: true }], { bytes: true, floor: 131072, format: netRate, plain: true });   // the full height is the speed of the link
    root.append(h('div', { class: 'read two' }, h('div', { title: 'Download' }, arrow(true), D.el), h('div', { title: 'Upload' }, arrow(false), U.el)), chart.el, part.el);
    return y => { const n = y.nets.find(q => q.id === id); if (n) { D.set(netRate(n.down)); U.set(netRate(n.up)); part.update(n); chart.o.max = n.linkSpeed / 8 || undefined; } };
  },

  board(root, m, ctx, x) {
    // Only sensors that say what they measure; the numbered ones wait in the details, where they can be given a name.
    const T = figure('large'), part = parts.mainboard(m, x), own = t => /mother|system|board|mainboard/i.test(named(t.name)), rest = h('div', { class: 'more rest' }); root.append(h('div', { class: 'read' }, T.el), part.el, rest);
    let keys; return y => {
      const all = y.board.temps.filter(t => !nameless(t.name)), t = all.find(own), others = all.filter(q => q !== t && !part.named.includes(q.name)).slice(0, 4), k = others.map(q => named(q.name)).join('|');
      if (k !== keys) { keys = k; rest.replaceChildren(...others.map(q => h('div', {}, h('span', { text: named(q.name) }), h('b')))); }
      others.forEach((q, i) => set(rest.children[i].lastChild, temp(q.value))); show(rest, others.length > 0); T.set(temp(t?.value), t ? level(boardKind(named(t.name)), t.value) : ''); part.update(y);
    };
  },

  storage(root) {
    const r = h('b'), w = h('b'), row = h('div', { class: 'vols' }); let key, cells = [];
    root.querySelector('header').append(h('div', { class: 'flow' }, r, h('span', { text: 'read' }), w, h('span', { text: 'write' }))); root.append(row);
    return x => {
      const list = volumes(x), k = list.map(v => v.letter).join();
      if (k !== key) { key = k; cells = list.map(v => { const M = meter('c4'), free = h('span'), art = parts.drive(v.disk.kind); return { M, free, art, el: h('div', { class: 'vol' }, art.el, h('b', { text: v.letter }), M.el, free) }; }); row.replaceChildren(...cells.map(c => c.el)); }
      list.forEach((v, i) => { cells[i].art.update(v.disk); cells[i].M.set((1 - v.free / v.size) * 100); set(cells[i].free, `${bytes(v.free, v.free < 10737418240 ? 1 : 0)} free`); attr(cells[i].el, 'data-level', v.free / v.size < .04 ? 'warn' : ''); });
      set(r, rate(x.disks.reduce((a, d) => a + d.read, 0))); set(w, rate(x.disks.reduce((a, d) => a + d.write, 0)));
    };
  },

  processes(root) {
    const rows = Array.from({ length: 4 }, () => { const n = h('span'), v = h('b'), bar = h('i'); return { n, v, bar, el: h('div', { class: 'top' }, n, v, bar) }; }); root.append(h('div', { class: 'tops' }, rows.map(r => r.el)));
    return x => { const list = [...x.activity.top].sort((a, b) => b.cpu - a.cpu), max = Math.max(25, list[0]?.cpu || 0); rows.forEach((r, i) => { const p = list[i]; show(r.el, !!p); if (!p) return; raw(r.n, p.name); set(r.v, num(p.cpu) + '%'); css(r.bar, 'width', (p.cpu / max * 100).toFixed(1) + '%'); }); };
  },

  cooling(root, m, ctx, x) {
    const items = allFans(x).slice(0, 4).map(f => { const svg = s('svg', { viewBox: '-26 -26 52 52', class: 'draw' }), arc = s('circle', { r: 23, class: 'arc', transform: 'rotate(-90)', pathLength: 100, 'stroke-dasharray': '0 100' }); svg.append(s('g', { class: 'fan' }, s('circle', { r: 23, class: 'track' }), arc), fan(0, 0, 19, 9)); const b = h('b'); return { name: f.name, arc, b, peak: 1200, el: h('div', { class: 'spin', title: named(f.name) }, svg, b) }; });
    root.append(h('div', { class: 'spins' }, items.length ? items.map(i => i.el) : h('p', { class: 'note', text: 'Case fans need administrator access.' })));
    return y => { const now = allFans(y); items.forEach(i => { const f = now.find(q => q.name === i.name); if (!f) return; i.peak = Math.max(i.peak, f.max ?? 0, f.value); set(i.b, f.value ? num(f.value) : 'Stopped'); attr(i.arc, 'stroke-dasharray', `${Math.max(0, Math.min(100, f.duty ?? f.value / i.peak * 100)).toFixed(0)} 100`); attr(i.arc, 'opacity', f.value ? 1 : 0); }); };
  },

  battery(root) { const P = figure('huge'), S = h('div', { class: 'large words' }), pack = parts.battery(); root.append(h('div', { class: 'read' }, P.el, S), pack.el); return x => { const b = x.battery; if (!b) return; P.set(num(b.charge) + '%', !b.pluggedIn && b.charge < 15 ? 'warn' : ''); set(S, b.pluggedIn ? 'Plugged in' : 'On battery'); pack.update(b); }; },

  events(root) {
    const list = h('div', { class: 'tops' }); let key; root.append(list);
    return x => { const k = x.events.map(e => e.time + 'x' + e.count).join(); if (k === key) return; key = k; list.replaceChildren(...(x.events.length ? x.events.slice(0, 3).map(e => h('div', { class: 'top', title: e.message }, h('span', { text: e.source.replace(/^Microsoft-Windows-/, '') }), h('b', { text: when(e.time) }))) : [h('p', { class: 'note', text: 'No errors in the system log this week.' })])); };
  },
};

/**
 * Places what is visible: figures in an even grid, the board beside them, the drives along the bottom.
 * The figures take the side nearest to the main monitor, because that is where the reader sits.
 */
export function placeGlance(grid, made, x, tune) {
  const W = grid.clientWidth, tall = W < innerHeight * 1.15, get = id => made.find(q => q.id === id)?.el, figures = made.length > 1;
  const plate = figures && (W < 760 || innerHeight < 560) ? null : get('board');   // the drawing is the first to give way in a small window
  const order = ['cpu', 'gpu', 'memory', 'network'], rank = q => (order.indexOf(q.id) + 99) % 99;   // the rest keep their usual order
  const tiles = made.filter(q => q.id !== 'board' && q.id !== 'storage').sort((a, b) => rank(a) - rank(b)).map(q => q.el), n = tiles.length;
  const cols = plate && !tall ? (n <= 2 ? 1 : n <= 6 ? 2 : 3) : tall ? Math.min(n, 2) : n <= 3 ? n : n === 4 ? 2 : 3, rest = n % cols;
  tiles.forEach((el, i) => { el.style.gridColumn = rest && i === n - 1 ? `span ${cols - rest + 1}` : ''; });
  const count = volumes(x).length || 1, across = Math.min(count, Math.max(1, Math.floor(W / (W < 620 ? 200 : 250)))), height = 58 + Math.ceil(count / across) * 84;
  const drives = n && height > grid.clientHeight * .42 ? null : get('storage');   // then the drives; a nearly full one still shows in the status
  grid.classList.toggle('tall', tall); grid.classList.toggle('noboard', !plate || !n); grid.style.setProperty('--drives', drives ? height + 'px' : '0px'); grid.style.setProperty('--across', across);
  grid.replaceChildren(...[n ? h('div', { class: 'vitals', style: `--cols:${cols}` }, tiles) : null, plate ? h('div', { class: 'side' }, plate, tune) : innerHeight < 480 ? null : tune, drives].filter(Boolean));
}
