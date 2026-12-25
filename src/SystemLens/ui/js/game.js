// The page of the game that runs: its own picture, and the few readings that matter while playing, in the colors of that picture.
import { h, s, tr, set, css, attr, raw, num, temp, bytes, level } from './util.js';
import { discrete } from './sections.js';
import { Chart, usual, cores } from './chart.js';
import { color } from './palettes.js';
import { cpuFan } from './glance.js';

const luma = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
/** Two colors out of a picture: a very dark one from its lower part, to go on below it, and the liveliest one, bright enough to be read on the first. */
export function tones(img) {
  const W = 48, H = 24, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = W; c.height = H; g.drawImage(img, 0, 0, W, H);
  const p = g.getImageData(0, 0, W, H).data, low = [0, 0, 0], hues = Array.from({ length: 12 }, () => [0, 0, 0, 0]); let n = 0;
  for (let i = 0; i < p.length; i += 4) {
    const [r, q, b] = [p[i], p[i + 1], p[i + 2]], hi = Math.max(r, q, b), lo = Math.min(r, q, b), d = hi - lo;
    if (i / 4 >= W * H * .55) { low[0] += r; low[1] += q; low[2] += b; n++; }
    if (d < 24) continue;
    const hue = (hi === r ? (q - b) / d + 6 : hi === q ? (b - r) / d + 2 : (r - q) / d + 4) % 6, w = d / hi * d, t = hues[Math.floor(hue * 2) % 12];
    t[0] += r * w; t[1] += q * w; t[2] += b * w; t[3] += w;
  }
  const dark = low.map(v => v / n), k = 17 / Math.max(17, luma(...dark)), best = hues.reduce((a, b) => b[3] > a[3] ? b : a);
  let accent = best[3] ? best.slice(0, 3).map(v => v / best[3]) : [200, 200, 200];
  const top = Math.max(...accent); accent = accent.map(v => v * 235 / top); const l = luma(...accent); if (l < 125) { const t = (125 - l) / (255 - l); accent = accent.map(v => v + (255 - v) * t); }
  const css = v => `rgb(${v.map(q => Math.round(q)).join(' ')})`; let light = 0; for (let i = 0; i < p.length; i += 4) light += luma(p[i], p[i + 1], p[i + 2]) / 255; light /= p.length / 4;
  return { dark: css(dark.map(v => v * k)), accent: css(accent), shade: Math.min(.9, .5 + light * .7).toFixed(2) };
}

/** A color of the palette as it is on the dashboard, only light enough for this page, which is dark under every palette. */
const bright = (hex, least = 105) => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), l = luma(...v), t = l < least ? (least - l) / (255 - l) : 0; return `rgb(${v.map(q => Math.round(q + (255 - q) * t)).join(' ')})`; };
/** The fastest fan of a graphics card stands for all of them. */
const most = g => g.fans.length ? { value: Math.max(...g.fans.map(f => f.value)), duty: g.fanDuty.length ? Math.max(...g.fanDuty.map(f => f.value)) : null } : null;
/** What every core does right now, side by side. */
function bars() {
  const el = h('div', { class: 'chart now' }); let all = [], tops = [], before = 0;
  return { el, series: [{}], o: {}, draw() {}, update() { const c = cores.at(-1) ?? []; if (all.length !== c.length) { all = c.map(() => h('i')); tops = c.map(() => ({ el: h('em'), v: 0, until: 0 })); el.replaceChildren(...all.map((i, n) => h('span', {}, i, tops[n].el))); css(el, '--gap', Math.max(2, Math.round(60 / Math.max(4, c.length))) + 'px'); } const now = Date.now(), dt = Math.min(5, (now - before) / 1000); if (dt < .2) return; before = now;
    c.forEach((v, i) => { const t = tops[i], up = v >= t.v; if (up) { t.v = v; t.until = now + 2000; } else if (now >= t.until) t.v = Math.max(v, t.v - 9 * dt); css(t.el, 'transition', up ? 'transform .3s ease-out' : `transform ${dt.toFixed(1)}s linear`); css(t.el, 'transform', `translateY(${(-Math.min(97.5, t.v)).toFixed(1)}%)`); css(all[i], 'transform', `scaleY(${Math.max(.015, v / 100).toFixed(3)})`); attr(all[i].parentElement, 'title', `${tr('Core')} ${i + 1}: ${Math.round(v)}%`); }); } };
}
const picture = (src, cls, alt = '') => h('img', { src, class: cls, alt, draggable: 'false' });

export function gamePage(body, m, x, ctx) {
  const box = body.parentElement, lines = [], percent = v => num(v) + '%', art = h('div', { class: 'art' }), title = h('div', { class: 'title' }), row = h('div', { class: 'figs' });
  const cell = (label, id, key, name) => { const v = h('span'), u = h('small'), a = h('b'), b = h('span'), line = id === 'cpu' ? bars() : new Chart([{ key, color: '#c9ccc4', label: name }], { max: 100, format: id ? percent : num, plain: true }); lines.push(line);
    const turn = h('b'), duty = h('span'), fan = h('div', { class: 'under fan', hidden: true }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 12, r: 10.5 }), s('circle', { cx: 12, cy: 12, r: 2 }), [0, 72, 144, 216, 288].map(r => s('path', { d: 'M12 10C11.4 7 13 4.6 16 4.2', transform: `rotate(${r} 12 12)` }))), turn, duty); const el = h(id ? 'button' : 'div', { class: 'fig', onclick: id ? () => ctx.open(id) : null }, h('span', { class: 'label', text: label }), h('div', { class: 'big' }, v, u), line.el, h('div', { class: 'under' }, a, b), fan);
    row.append(el); return (value, unit, first, second, lv, f) => { set(v, value); set(u, unit); raw(a, first); attr(a, 'data-level', lv || ''); set(b, second); fan.hidden = f?.value == null; if (!fan.hidden) { set(turn, f.value > 0 ? num(f.value) + ' rpm' : 'Fan stopped'); set(duty, f.value > 0 && f.duty != null ? num(f.duty) + '%' : ''); } }; };
  const fps = cell('Frames per second', null, 'fps', 'FPS'), gpu = cell('Graphics', 'gpu', `g${x.gpus.indexOf(discrete(x))}`, 'Load'), cpu = cell('Processor', 'cpu', 'cpu', 'Load'), mem = cell('Memory', 'memory', 'mem', 'In use');
  let live = '#c9ccc4';   // the frame rate wears the color of the game, the rest what they wear on the dashboard
  const paint = (c = live) => { live = c; [c, ...['c3', 'c1', 'c2'].map(k => bright(color[k]))].forEach((k, i) => { const l = lines[i]; if (l.series[0].color === k) return; l.series[0].color = k; css(l.el, '--k', k); css(l.el.parentElement, '--n', i ? bright(color[['c3', 'c1', 'c2'][i - 1]], 140) : c); l.draw(); }); };
  const back = h('button', { class: 'back', 'aria-label': 'Back to the dashboard', onclick: ctx.close }, s('svg', { viewBox: '0 0 18 18', 'aria-hidden': 'true' }, s('path', { d: 'M11 3L5 9l6 6' })), h('span', { text: 'Dashboard' }));
  body.append(art, back, title, row);
  let shown;
  function dress(game) {
    const a = ctx.art(game), key = game.key + (a?.hero ?? a?.cover ?? ''); if (key === shown) return; shown = key;
    const src = a?.hero ?? a?.cover; art.className = 'art' + (a?.hero ? '' : a?.cover ? ' soft' : ' none'); art.replaceChildren(); box.style.removeProperty('--deep'); box.style.removeProperty('--live'); paint('#c9ccc4');
    if (src) { const img = picture(src, 'wide'); img.onload = () => { const t = tones(img); css(box, '--deep', t.dark); css(box, '--live', t.accent); paint(t.accent); css(box, '--shade', t.shade); img.classList.add('in'); }; img.onerror = () => img.remove(); art.append(img); }
    const name = h('h1'); raw(name, game.name);
    if (a?.logo) { const logo = picture(a.logo, 'logo', game.name); logo.onerror = () => title.replaceChildren(name); title.replaceChildren(logo); } else title.replaceChildren(...[!a?.hero && a?.cover ? picture(a.cover, 'cover') : null, name].filter(Boolean));
  }
  const page = y => {
    const p = y.game, g = discrete(y); if (p) dress(p); paint(); lines[0].o.max = usual('fps', 60);
    fps(p?.fps ? num(p.fps) : '–', '', p?.low ? num(p.low) : '', p?.low ? '1% low' : p?.fps ? '' : m.elevated === false ? 'Needs administrator access' : 'Loading');
    if (g) gpu(num(g.load), '%', temp(g.temp), g.vramTotal ? `${bytes(g.vramUsed)} VRAM` : '', level('gpu', g.temp), most(g));
    cpu(num(y.cpu.load), '%', y.cpu.temp ? temp(y.cpu.temp) : '', y.cpu.clock ? `${(y.cpu.clock / 1000).toFixed(1)} GHz` : '', level('cpu', y.cpu.temp), cpuFan(y));
    const share = y.memory.used / y.memory.total * 100; mem(num(share), '%', bytes(y.memory.used), `of ${bytes(y.memory.total)}`, share > 93 ? 'warn' : '');
  };
  page.live = () => lines[2].update(); page.live(); return page;
}
