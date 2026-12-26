// The player beside the meter: a pocket device of the same make, with the cover and the song on its screen and three keys below. Its letters
// are of dots, amber next to the needles and pale blue next to the spectrum.
import { h, s, css, attr } from './util.js';
import { controls, seeker } from './song.js';
import { row } from './deck.js';
import { timeline, fits } from './dots.js';

const WIDE = 270, INKS = { needles: ['255 200 112', '226 160 82', '240 178 96'], digital: ['205 238 255', '150 200 228', '180 222 245'] };
const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export function portable(ctx) {
  const cover = h('div', { class: 'sleeve' }), words = h('div', { class: 'said', role: 'img' }), track = h('div', { class: 'track' }), far = h('div', { class: 'run' }), lamp = h('i', { class: 'live' }), keys = controls(ctx, 'key '), seek = seeker(track, ctx);
  const el = h('div', { class: 'about portable', hidden: true, onclick: ctx.leave }, h('div', { class: 'print' }, lamp, h('span', { text: 'PORTABLE' })), h('div', { class: 'screen' }, cover, h('div', { class: 'text' }, words, far)), h('div', { class: 'pad' }, keys.buttons));
  let song = null, look, ink, time, said, second = -1;
  /** The title broken between words, in two lines at most; smaller when it is long. */
  function lines(text) {
    const split = height => { const all = ['']; for (const word of text.split(' ')) { const more = (all.at(-1) + ' ' + word).trim(); if (!all.at(-1) || all.length === 2 || fits(more, WIDE, height)) all[all.length - 1] = more; else all.push(word); } return all; };
    const large = split(36); return large.every(q => fits(q, WIDE, 36)) ? [large, 36] : [split(29), 29];
  }
  function write() {
    if (!song || !time) return; const about = song.title + '\n' + song.artist + '\n' + song.duration; if (about === said) return; said = about; second = -1;
    const [title, height] = lines(song.title ?? ''), rows = [...title.map(q => [q, height, ink[0]]), [song.artist ?? '', 27, ink[1]]];
    words.replaceChildren(...rows.map(([q, high, color]) => { const one = row(WIDE, high, color, WIDE); one.write(q); return one.el; })); attr(words, 'aria-label', [song.title, song.artist].filter(Boolean).join(', '));
    const [from, size] = time.length(song.duration, song.duration ? clock(song.duration) : ''); css(track, 'left', from * 100 + '%'); css(track, 'width', size * 100 + '%');
  }
  return { el, cover,
    dress(next) {
      if (next === look) return; look = next; said = undefined; ink = INKS[next]; attr(el, 'data-look', next);
      time = timeline(WIDE, 25, ink[2]); far.replaceChildren(time.el, track); write(); this.tick();
    },
    show(next) { song = next; el.hidden = !song; if (!song) return; keys.show(song); seek(song); attr(lamp, 'data-on', !!song.playing); write(); second = -1; this.tick(); },
    tick() { if (!song || !time) return; const at = ctx.at(), now = Math.floor(at / 1000); if (now === second) return; second = now; time.at(clock(at), song.duration ? at / song.duration : 0); } };
}

/** Points joined by a soft curve, as one path for each part; the parts are divided at the places given. */
function curve(points, cuts) {
  const n = q => q.toFixed(1), out = []; let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p, a, b, q] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    if (cuts.includes(i)) { out.push(d); d = `M${n(a[0])} ${n(a[1])}`; }
    d += `C${n(a[0] + (b[0] - p[0]) / 6)} ${n(a[1] + (b[1] - p[1]) / 6)} ${n(b[0] - (q[0] - a[0]) / 6)} ${n(b[1] - (q[1] - a[1]) / 6)} ${n(b[0])} ${n(b[1])}`;
  }
  return [...out, d];
}
/** The braided cord from the portable player to the socket of the meter. It is longer than it needs to be and lies in two loops, and it is
    laid anew whenever one of the two moves. */
export function cord(hall, from, amp) {
  const PARTS = ['under', 'core', 'dark', 'light', 'thread', 'shade', 'glint'], pieces = [0, 1, 2].map(() => Object.fromEntries(PARTS.map(c => [c, s('path', { class: c })])));   // each lies on the one before
  const ring = (y, high) => s('rect', { x: -5.6, y, width: 11.2, height: high, rx: 1, class: 'metal' });
  const plug = s('g', {}, s('rect', { x: -5, y: 2, width: 10, height: 36, rx: 2.5, class: 'metal' }), s('path', { d: 'M-5 12H5M-5 15H5M-5 18H5M-5 21H5M-5 24H5', class: 'rib' }), ring(32, 7), s('circle', { r: 9, class: 'metal' }), s('circle', { r: 6, class: 'cap' })), out = s('g', {}, ring(-1, 5), s('rect', { x: -4.8, y: 4, width: 9.6, height: 16, rx: 2, class: 'metal' }), s('path', { d: 'M-4.8 8H4.8M-4.8 11H4.8M-4.8 14H4.8', class: 'rib' }));
  const el = s('svg', { class: 'cord', 'aria-hidden': 'true' }, s('defs', {}, s('linearGradient', { id: 'brass' }, ['#5f451b', '#f0d495', '#c39a4c', '#5a4018'].map((c, i) => s('stop', { offset: [0, .3, .6, 1][i], 'stop-color': c })))), pieces.map(p => PARTS.map(c => p[c])), out, plug); let was;
  /** Strands that cross over the cord: from both edges to the middle, a little further on. */
  function braid({ core, dark, light, thread }, k) {
    const long = core.getTotalLength(), half = 4.4 * k, step = 3.1 * k, sets = [[], [], []], at = (q, side) => { const p = core.getPointAtLength(q), a = core.getPointAtLength(Math.max(0, q - 1)), b = core.getPointAtLength(Math.min(long, q + 1)), z = Math.hypot(b.x - a.x, b.y - a.y) || 1; return `${(p.x - (b.y - a.y) / z * side).toFixed(1)} ${(p.y + (b.x - a.x) / z * side).toFixed(1)}`; };
    for (let n = 0; n * step < long - step * 2; n++) for (const side of [-1, 1]) sets[(n + (side > 0 ? 3 : 0)) % 6 === 0 ? 2 : n % 2].push(`M${at(n * step, side * half)}L${at((n + 1.5) * step, -side * half * .12)}`);
    [dark, light, thread].forEach((p, i) => attr(p, 'd', sets[i].join('')));
  }
  function lay() {
    const o = hall.getBoundingClientRect(), a = from.getBoundingClientRect(), b = amp.getBoundingClientRect(), k = b.width / 1337, x = a.left - o.left + a.width * .74, y = a.bottom - o.top, u = b.left - o.left + b.width * 212 / 1150, v = b.top - o.top + b.height * 334 / 384, end = v + 38 * k;
    const on = a.width > 0 && b.left > a.right; el.style.display = on ? '' : 'none'; if (!on) return;
    const n = q => q.toFixed(1), deep = end - y > 20 * k, low = deep ? end - y + 37 * k : 119 * k, room = deep ? 1 : Math.min(1, (u - x) / (390 * k));   // beside the lyrics the meter stands lower, and the loops lie in the gap
    const [far, on1, wide, high, slim] = deep ? [74, 44, 66, 16, 6] : [200, 34, 100, 35, 16], points = deep ? [[x, y + 16 * k], [x - 2 * k, y + low * .5], [x + 14 * k, y + low - 6 * k]] : [[x, y + 16 * k], [x + k, y + 60 * k], [x + 30 * k, y + 108 * k], [x + 104 * k, y + 120 * k]], lead = points.length - 1;
    for (let i = 0; i <= 24; i++) { const w = i / 24, r = Math.PI / 2 - w * 4 * Math.PI; points.push([x + (far + on1 * w) * k * room + Math.cos(r) * (wide - slim * w) * k * room, y + low - (high - (deep ? 3 : 7) * w) * k + Math.sin(r) * (high - (deep ? 2 : 5) * w) * k]); }
    const last = points.at(-1); points.push([last[0] + (u - last[0]) * .52, last[1] - (deep ? 2 : 24) * k], [u - (deep ? 16 : 12) * k, last[1] - (last[1] - end) * .42], [u, end + 14 * k], [u, end]);
    const ways = curve(points, [lead + 7, lead + 19]); if (ways.join() === was) return; was = ways.join(); el.style.setProperty('--k', k);
    pieces.forEach((p, i) => { for (const c of ['under', 'core', 'shade', 'glint']) attr(p[c], 'd', ways[i]); braid(p, k); });
    attr(plug, 'transform', `translate(${n(u)} ${n(v)}) scale(${k.toFixed(3)})`); attr(out, 'transform', `translate(${n(x)} ${n(y)}) scale(${k.toFixed(3)})`);
  }
  const seen = new ResizeObserver(lay); for (const e of [hall, from, amp, amp.parentElement]) seen.observe(e);
  hall.append(el); return () => seen.disconnect();
}
