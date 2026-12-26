// The sound meters, drawn after two pieces of hi-fi from the nineties: a power amplifier with needles behind lit glass, and a sound
// processor with a fluorescent spectrum. Everything that looks like a lamp or a button is one.
import { h, s, tr, raw, set, css, attr, num, temp, level } from './util.js';
import { discrete } from './sections.js';
import { tones } from './game.js';
import { songPanel, engraved } from './song.js';
import { songDeck } from './deck.js';
import { karaoke } from './karaoke.js';
import { portable, cord } from './portable.js';

// The front is 1150 x 384 units, its window 1000 x 200 with the corner at 75, 76.
const X = 75, Y = 76, HALF = 166, DEEP = 148, ROW = 34, MIDDLE = [274, 726];
/** Where a power in watts stands on the upper row, from -1 to 1. The scale is nearly logarithmic, wider at the loud end. */
const MARKS = [[-3, -1], [-2, -.832], [-1, -.626], [0, -.386], [1, -.048], [1.699, .3], [2, .514], [2.301, .79], [2.477, 1]];
const spot = w => { if (w <= -3) return Math.max(-1.05, -1 + (w + 3) * .1); for (let i = 1; i < MARKS.length; i++) if (w <= MARKS[i][0]) { const [a, x] = MARKS[i - 1], [b, y] = MARKS[i]; return x + (w - a) / (b - a) * (y - x); } return 1.03; };
const text = (x, y, t, cls, more) => s('text', { x, y, class: cls, ...more }, t);

function scale(cx, name) {
  const px = cx, py = ROW + DEEP, ray = (u, a, b, cls) => s('path', { class: cls, d: `M${(px + HALF * u * (1 - a)).toFixed(2)} ${(ROW + DEEP * a).toFixed(2)}L${(px + HALF * u * (1 - b)).toFixed(2)} ${(ROW + DEEP * b).toFixed(2)}` }), log = Math.log10;
  const watts = [.001, .01, .1, 1, 10, 50, 100, 200, 300], fine = [.006, .008, ...[.01, .1, 1].flatMap(d => [2, 3, 4, 6, 8].map(k => k * d)), 20, 30, 40, 70, 150, 230, 265], db = [-50, -40, -30, -20, -10, -5, 0, 2, 4], small = [...Array.from({ length: 20 }, (_, i) => -48 + i * 2).filter(v => v % 10), -8, -6.5, -2.5, 1, 3];
  return s('g', { class: 'scale' }, watts.map(w => [ray(spot(log(w)), 0, .325, 'long'), text(px + HALF * spot(log(w)) - (w < .05 ? 4 : 0) - (w === .001 ? 3 : 0), ROW - 5.5, String(w), 'watt')]), fine.map(w => ray(spot(log(w)), .14, .325, 'fine')),
    db.map(d => [ray(spot(d / 10 + 2), .422, .468, 'long'), text(px + HALF * spot(d / 10 + 2) * (1 - .39) - (d < 0 ? 1.5 : 0), ROW + DEEP * .39 + 2, (d > 0 ? '+' : '') + String(d).replace('-', '−'), 'db')]), small.map(d => ray(spot(d / 10 + 2), .43, .462, 'fine')),
    text(px + 4, 119.5, 'WATTS(8Ω)/dB', 'name'), s('path', { class: 'fine', d: `M${px - 24} 122H${px + 32}` }), text(px + 4, 128.4, name, 'name'));
}
/** One lamp of the front, with its name above it. */
const lamp = (x, y, color) => { const el = s('circle', { cx: x, cy: y, r: 2.1, class: 'led ' + color }); return { el: s('g', {}, s('circle', { cx: x, cy: y, r: 3.1, class: 'hole' }), el), on: v => attr(el, 'data-on', v) }; };
const stops = (...list) => list.map(([o, c, a]) => s('stop', { offset: o, 'stop-color': c, 'stop-opacity': a ?? 1 }));

function front(kind, brand, grade, ...kids) {   // the metal around the window
  const warm = kind === 'digital';
  return s('svg', { viewBox: '0 0 1150 384', class: 'front', 'aria-hidden': 'true' },
    s('defs', {}, s('linearGradient', { id: 'metal', x2: 0, y2: 1 }, warm ? stops([0, '#3b3733'], [.03, '#2d2a27'], [.8, '#262321'], [1, '#1b1917']) : stops([0, '#33302e'], [.02, '#1a1918'], [.2, '#151413'], [1, '#0f0f10'])), s('linearGradient', { id: 'panel', x2: 0, y2: 1 }, stops([0, '#3a3634'], [.05, '#1f1d1c'], [.7, '#262424'], [1, '#17171a'])),
      s('radialGradient', { id: 'bolt', cx: .4, cy: .3 }, stops([0, '#4a4a4c'], [.35, '#1b1b1d'], [1, '#060607'])), s('linearGradient', { id: 'gold' }, stops([0, '#8d7148'], [.5, '#d9bd8b'], [1, '#8d7148']))),
    s('rect', { width: 1150, height: 384, rx: 5, fill: 'url(#metal)' }), brand, grade, text(1128, 46, warm ? 'DIGITAL SPECTRUM METER' : 'STEREO LEVEL METER', 'model'),
    s('rect', { y: 291, width: 1150, height: 93, fill: 'url(#panel)' }), s('path', { d: 'M0 290.6H1150', stroke: '#000', 'stroke-width': 1.6 }), kids,
    s('g', { class: 'jack' }, s('circle', { cx: 212, cy: 334, r: 10, fill: 'url(#gold)' }), s('circle', { cx: 212, cy: 334, r: 6.2, fill: '#050505' }), text(212, 315, 'SIGNAL', 'cap')), text(112, 315, 'POWER', 'cap'), warm && text(752, 315, 'DISPLAY', 'cap'), text(565, 341, warm ? 'Digital Spectrum Meter' : 'Stereo Level Meter', 'script'), text(925, 315, 'METER', 'cap'));
}

/** The name on the metal: the player that is heard. */
const label = (cls, write) => { const el = text(22, 47, '', 'brand ' + cls), grade = text(575, 46, '', 'model grade'); return { el, grade, source(n, quality) { raw(el, n ? write(n) : 'SystemLens'); raw(grade, engraved(quality)); } }; };

/** Moves one needle. The level is held for a moment, as the capacitor of such a meter does, and the needle has a mass of its own. */
function needle(hand) {
  let u = -1.05, v = 0, e = 0, shown = 9;
  return (x, dt) => {
    e += (x - e) * (1 - Math.exp(-dt / (x > e ? .01 : .18))); const want = e > 1e-5 ? spot(2 * Math.log10(e) + 2) : -1.05;
    for (let left = dt; left > 0; left -= .004) { const t = Math.min(left, .004); v += ((want - u) * 2200 - v * 70) * t; u += v * t; if (u < -1.05 || u > 1.04) { u = Math.min(1.04, Math.max(-1.05, u)); v *= -.18; } }
    if (Math.abs(u - shown) > .0006) { shown = u; hand.style.transform = `rotate(${(Math.atan(u * HALF / DEEP) * 180 / Math.PI).toFixed(2)}deg)`; } return Math.abs(want - u) + Math.abs(v) > .004;
  };
}

function needles() {
  const brand = label('hand-written', n => n === n.toUpperCase() ? n[0] + n.slice(1).toLowerCase() : n), left = lamp(103 + X, 181 + Y, 'amber'), right = lamp(134 + X, 181 + Y, 'red'), sources = ['TIDAL', 'SPOTIFY', 'ALL'].map((n, i) => ({ n, name: text(812 + i * 54, 173.5, n, 'tiny'), ...lamp(X + 812 + i * 54, Y + 181, 'red') })), hands = MIDDLE.map(() => h('i', { class: 'hand' }));
  const glass = s('g', { transform: `translate(${X} ${Y})` },
    s('defs', {}, s('linearGradient', { id: 'plate', x2: 0, y2: 1 }, stops([0, '#ffc04a'], [.22, '#f8b548'], [.7, '#efb155'], [1, '#f3b65c'])), s('linearGradient', { id: 'side' }, stops([0, '#ffb23c', .75], [.1, '#ffb23c', .12], [.42, '#d9b074', .34], [.62, '#dcb277', .22], [.9, '#ff9c1e', .3], [1, '#f58f14', .75])), s('radialGradient', { id: 'glow', cx: .5, cy: 0, r: .75 }, stops([0, '#ffe2a0', .55], [1, '#ffe2a0', 0])),
      s('linearGradient', { id: 'ledge', x2: 0, y2: 1 }, stops([.71, '#ffd38c'], [.735, '#ffbf69'], [.79, '#ffb963'], [.815, '#e6b083'], [.9, '#dba67d'], [1, '#c48f68'])), s('linearGradient', { id: 'shelf' }, stops([0, '#fff', .16], [.12, '#fff', 0], [.6, '#fff', 0], [1, '#ff9a2a', .28])), s('linearGradient', { id: 'wall' }, stops([0, '#ffd091'], [1, '#e79a43'])), s('linearGradient', { id: 'wall2' }, stops([0, '#ee9120'], [1, '#ffc27a'])),
      s('linearGradient', { id: 'edge', x2: 0, y2: 1 }, stops([0, '#5a2c00', .5], [.06, '#5a2c00', .06], [.12, '#5a2c00', 0])), s('clipPath', { id: 'pane' }, s('path', { d: 'M0 0H1000L992 192Q991 200 983 200H17Q9 200 8 192Z' }))),
    s('path', { d: 'M-52 -1H1052V206H-52Z', fill: '#050505' }), [[-29, 42], [-25, 176], [1029, 42], [1025, 176]].map(([x, y]) => [s('circle', { cx: x, cy: y, r: 15.5, fill: 'url(#bolt)', stroke: '#000' }), s('path', { d: `M${x - 10} ${y - 8}A13 13 0 0 1 ${x + 9} ${y - 9}`, class: 'shine' })]),
    s('g', { 'clip-path': 'url(#pane)' }, s('rect', { width: 1000, height: 200, fill: 'url(#ledge)' }), s('rect', { y: 160, width: 1000, height: 40, fill: 'url(#shelf)' }), s('path', { d: 'M0 0H26L38 136 10 200H0Z', fill: 'url(#wall)' }), s('path', { d: 'M1000 0H974L962 136 990 200H1000Z', fill: 'url(#wall2)' }),
      s('path', { d: 'M26 0H974L964 134Q963 142.8 955 142.8H45Q37 142.8 36 134Z', fill: 'url(#plate)' }), s('path', { d: 'M26 0H974L964 134Q963 142.8 955 142.8H45Q37 142.8 36 134Z', fill: 'url(#side)' }), s('path', { d: 'M26 0H974L964 134Q963 142.8 955 142.8H45Q37 142.8 36 134Z', fill: 'url(#glow)' }),
      s('g', { opacity: .3, transform: 'translate(0 16) scale(1 -1) translate(0 -88)' }, s('clipPath', { id: 'mirror' }, s('rect', { x: 0, y: 88, width: 1000, height: 16 })), s('g', { 'clip-path': 'url(#mirror)' }, MIDDLE.map(c => scale(c, '')))),
      MIDDLE.map((c, i) => scale(c, ['LEFT POWER', 'RIGHT POWER'][i])), s('g', { class: 'scale' }, text(500, 119.5, 'WIDE RANGE SCALE', 'name'), s('path', { class: 'fine', d: 'M458 122H542' }), text(500, 128.4, 'OUTPUT LEVEL METER', 'name')),
      s('g', { class: 'scale' }, text(118.5, 167, 'LEVEL MONITOR', 'name'), text(103, 174.5, 'SIGNAL', 'tiny'), text(134, 174.5, 'PEAK', 'tiny'), sources.map(q => q.name), s('path', { class: 'fine', d: 'M812 190.5H846M886 190.5H920M812 188.8V190.5M920 188.8V190.5' }), text(866, 192.6, 'SOURCE', 'tiny')),
      s('rect', { width: 1000, height: 200, fill: 'url(#edge)' }), s('rect', { y: 9, width: 1000, height: 6, fill: '#fff', opacity: .14 })),
    s('path', { d: 'M-52 9H0M1000 9H1052', stroke: '#fff', 'stroke-opacity': .1, 'stroke-width': 6 }), s('path', { d: 'M8 206H992', stroke: '#e6b98f', 'stroke-width': 1.5 }), s('path', { d: 'M-52 212H1052', stroke: '#6d5a49', 'stroke-width': .8 }));
  const night = h('i', { class: 'night' }), el = h('div', { class: 'unit' }, front('needles', brand.el, brand.grade, glass, left.el, right.el, sources.map(q => q.el)), h('div', { class: 'pane' }, hands), night);
  const swing = hands.map(needle); let peakUntil = 0;
  return { el, source: (n, quality) => { brand.source(n, quality); const at = sources.findIndex(q => q.n === n?.toUpperCase()); sources.forEach((q, i) => q.on(i === (at < 0 ? 2 : at))); raw(sources[2].name, n && at < 0 ? 'AUX' : 'ALL');   // any other player comes in there
    }, move(x, dt, now) {
    const busy = swing.map((f, i) => f(i ? x.r : x.l, dt)).some(Boolean);
    if (x.p > .985) peakUntil = now + 300; left.on(x.l + x.r > .002); right.on(now < peakUntil); return busy || now < peakUntil;
  } };
}

const HERTZ = [['31.5', 0], ['63', 3], ['100', 5], ['160', 7], ['315', 9], ['630', 11], ['1k', 13], ['1.6k', 15], ['3.15k', 17], ['6.3k', 19], ['10k', 21], ['16k', 23]], BANDS = 24, ROWS = 24, WIDE = 900;
/** The displays of the spectrum. The first four are those of the real devices; in the rain the columns hang from the top and their tips drip. */
const DISPLAYS = [['bar', 'BAR'], ['dot', 'DOT'], ['hold', 'PEAK HOLD'], ['twelve', '12 BAND'], ['rain', 'RAIN'], ['mirror', 'MIRROR']];
const display = id => DISPLAYS.find(d => d[0] === id) ?? DISPLAYS[0];
/** Where each column begins and ends, from 0 to 1. Twelve bands leave room for a broad one with the level of everything. */
const columns = how => how === 'twelve' ? [...Array.from({ length: 12 }, (_, i) => [i / 13.8, (i + 1) / 13.8]), [12.5 / 13.8, 1]] : Array.from({ length: BANDS }, (_, i) => [i / BANDS, (i + 1) / BANDS]);

/** The fluorescent columns: they rise at once and fall slowly, both with a trace of inertia. Each is copied from a lit and an unlit one, and only when it has changed. */
function tube(rows, how) {
  const c = h('canvas', { class: 'tube', 'aria-hidden': 'true' }), g = c.getContext('2d'), places = columns(how), n = places.length, twelve = how === 'twelve', rain = how === 'rain', hold = how === 'hold';
  const lv = new Float32Array(n), speed = new Float32Array(n), top = new Float32Array(n), until = new Float64Array(n), drops = places.map(() => []), last = new Array(n); let gain = 0, W = 0, H = 0, cols = [];
  const edge = r => H - Math.round(r * H / rows);
  function strip(w, lit) {
    const k = h('canvas', { width: w, height: H }), p = k.getContext('2d'), sy = H / rows, side = Math.max(1, Math.round(w * .17)), paint = (fill, grow) => { p.fillStyle = fill; for (let r = 0; r < rows; r++) p.fillRect(side - grow, r * sy + sy * .2 - grow, w - side * 2 + grow * 2, sy * .58 + grow * 2); };
    if (lit) { paint('rgb(80 175 255 / .2)', sy * .3); paint('#cdeeff', 0); } else paint('rgb(150 190 225 / .045)', 0); return k;
  }
  /** Lights the rows of one column, given as pairs of first and last + 1, counted from below. */
  function draw(b, lit) { const { x, w, on, off } = cols[b]; g.clearRect(x, 0, w, H); g.drawImage(off, x, 0); for (let i = 0; i < lit.length; i += 2) { const y = edge(lit[i + 1]), t = edge(lit[i]) - y; if (t > 0) g.drawImage(on, 0, y, w, t, x, y, w, t); } }
  new ResizeObserver(() => {
    W = c.width = Math.round(c.clientWidth * devicePixelRatio); H = c.height = Math.round(c.clientHeight * devicePixelRatio); if (!W || !H) { cols = []; return; } const made = new Map();
    cols = places.map(([a, z]) => { const x = Math.round(a * W), w = Math.round(z * W) - x; if (!made.has(w)) made.set(w, { on: strip(w, true), off: strip(w, false) }); return { x, w, ...made.get(w) }; }); last.fill(''); for (let b = 0; b < n; b++) draw(b, []);
  }).observe(c);
  return { c, move(x, dt, now) {
    // Music is weaker towards the top, so the upper bands are lifted a little; quiet music is lifted as a whole.
    const bands = x.bands?.length ? x.bands : null, high = bands ? Math.max(...bands) : -100; if (high > -75) gain += (Math.min(30, Math.max(0, -13 - high)) - gain) * (1 - Math.exp(-dt / (high + gain > -13 ? .25 : 9)));
    const at = b => (bands[b] + gain + b * .55 + 57) / 47 * rows; let busy = false;
    for (let b = 0; b < n; b++) {
      const v = twelve && b === 12 ? (20 * Math.log10(Math.max(x.l, x.r) + 1e-6) + 40) / 40 * rows : !bands ? 0 : twelve ? Math.max(at(b * 2), at(b * 2 + 1)) : at(b), before = lv[b]; if (v > before) { lv[b] = Math.min(rows, before + (v - before) * (1 - Math.exp(-dt / .022))); speed[b] = 0; } else { speed[b] = Math.min(1.42 * rows, speed[b] + 9 * rows * dt); lv[b] = Math.max(v, before - speed[b] * dt, 0); } busy ||= lv[b] > .5; const h = Math.round(lv[b]), lit = [];
      if (rain) {
        const d = drops[b]; if (lv[b] > before + 1 && d.length < 3 && !(d.at(-1)?.y < lv[b] + rows * .16)) d.push({ y: lv[b], v: 0, from: now + 250 });   // a drop hangs at the tip for a moment, then falls ever faster
        for (const p of d) { if (now > p.from && p.y >= lv[b]) { p.v += 1.3 * rows * dt; p.y += p.v * dt; } else p.y = Math.max(p.y, lv[b]); } while (d[0]?.y >= rows) d.shift(); busy ||= d.length > 0;
        lit.push(rows - h, rows); for (const p of d) { const r = rows - 1 - Math.floor(p.y); if (r >= 0 && r < rows - h) lit.push(r, r + 1); }
      } else {
        if (lv[b] >= top[b]) { top[b] = lv[b]; until[b] = now + (hold ? 2600 : 1500); } else if (now > until[b]) top[b] = Math.max(lv[b], top[b] - (hold ? .5 : .15) * rows * dt); busy ||= top[b] > .5; const t = Math.round(top[b]);
        if (how === 'dot') lit.push(Math.max(0, h - 2), h);
        else if (how === 'mirror') { const half = rows / 2, a = Math.round(h / 2), p = Math.round(t / 2); lit.push(half - a, half + a); if (p > a) lit.push(half + p - 1, half + p, half - p, half - p + 1); }
        else { lit.push(0, h); if (t > h) lit.push(t - 1, t); }
      }
      if (!cols.length) continue; const key = lit.join(); if (key !== last[b]) { last[b] = key; draw(b, lit); }
    }
    return busy;
  } };
}

function spectrum(how) {
  const { c, move } = tube(ROWS, how), brand = label('', n => n), dots = [0, 1, 2, 3, 4].map(i => [46, 954].map(x => s('circle', { cx: X + x, cy: Y + 27 + i * 32.6, r: 1.5, class: 'dot' }))), middle = b => { const [a, z] = columns(how)[b]; return X + 50 + (a + z) / 2 * WIDE; };
  const el = h('div', { class: 'unit' }, front('digital', brand.el, brand.grade, s('rect', { x: X - 8, y: Y - 7, width: 1016, height: 214, rx: 7, fill: '#0b0a09', stroke: '#4d4843', 'stroke-width': 1.4 }), s('rect', { x: X, y: Y, width: 1000, height: 200, rx: 3, fill: '#030405' }), s('rect', { x: X + 36, y: Y + 14, width: 928, height: 160, fill: '#160a0c', opacity: .55 }), dots, text(X + 24, Y + 187, '(Hz)', 'hz'),
    HERTZ.map(([t, b], i) => text(middle(how === 'twelve' ? i : b), Y + 187, t, 'hz')), how === 'twelve' && text(middle(12), Y + 187, 'LEVEL', 'hz'), s('path', { d: `M${X} ${Y}H${X + 1000}L${X + 800} ${Y + 60}H${X}Z`, fill: '#fff', opacity: .018 })), c, h('i', { class: 'night' }));
  return { el, source: brand.source, move };
}

/** The same two meters as a strip of 386 x 64, for the main screen. */
export function smallMeter(kind, how) {
  if (kind === 'digital') { const t = tube(10, display(how)[0]); return { parts: [t.c], move: t.move }; }
  const down = 62, half = down * HALF / DEEP, top = 12, hands = [0, 1].map(() => h('i', { class: 'hand' })), swing = hands.map(needle), ray = (cx, u, a, b, cls) => s('path', { class: cls, d: `M${(cx + half * u * (1 - a)).toFixed(1)} ${(top + down * a).toFixed(1)}L${(cx + half * u * (1 - b)).toFixed(1)} ${(top + down * b).toFixed(1)}` });
  const face = s('svg', { viewBox: '0 0 386 64', 'aria-hidden': 'true' }, [96.5, 289.5].map((cx, i) => [[-3, -2, -1, 0, 1, 1.7, 2, 2.3, 2.477].map(w => ray(cx, spot(w), 0, .34, 'long')), [-2.4, -1.5, -.5, .3, .6, 1.3, 1.5, 1.85, 2.17].map(w => ray(cx, spot(w), .16, .34, 'fine')), text(cx - 84, 57, 'LR'[i], 'side')]));
  return { parts: [face, ...hands], move: (x, dt) => swing.forEach((f, i) => f(i ? x.r : x.l, dt)) };
}

/** The page of the meters. It opens with only the devices on the screen; a click there leads to the song and its lyrics, the power key and Esc to the main screen. */
export function vuPage(body, m, x, ctx) {
  const box = body.parentElement, name = h('h2'), stand = h('div', { class: 'stand' }), figs = h('div', { class: 'stats' }), hint = h('p', { class: 'mute', hidden: true, text: 'The level cannot be measured, probably because the player keeps the output for itself (exclusive mode)' });
  const back = h('button', { class: 'back', 'aria-label': 'Back to the dashboard', onclick: ctx.close }, s('svg', { viewBox: '0 0 18 18', 'aria-hidden': 'true' }, s('path', { d: 'M11 3L5 9l6 6' })), h('span', { text: 'Dashboard' }));
  const alone = () => document.body.classList.contains('solo'), solo = on => { document.body.classList.toggle('solo', on); stack(); }, turn = on => ctx.turn(() => solo(on)), pocket = portable({ ...ctx, leave: () => turn(true) }), stage = karaoke(() => part.button.click()), part = songPanel(box, tones, ctx, pocket, stage), deck = songDeck({ ...ctx, leave: () => turn(false) });
  const away = () => ctx.song() ? turn(false) : ctx.close();   // without a song there is nothing more to show
  /** Alone on the screen, the meter stands below a tuner of the same line that shows the song. */
  function stack() { const on = alone() && !!ctx.song(); stand.classList.toggle('stacked', on); if (on) deck.dress(ctx.vu() === 'digital' ? 'digital' : 'needles', ctx.player()); deck.show(on ? ctx.song() : null); }
  const amp = h('div', { class: 'amp', role: 'button', tabindex: 0, 'aria-label': 'Only the meters, and back', onclick: () => alone() ? away() : turn(true) }); stand.append(deck.el, amp);
  const press = (cls, label, name, fn) => h('button', { class: 'key ' + cls, 'aria-label': name, onclick: e => { e.stopPropagation(); fn(); } }, h('span', {}, label)), power = press('power', '', 'Back to the dashboard', ctx.close), keys = [['needle', 'ANALOG'], ['digital', 'DIGITAL']].map(([id, t]) => ({ id, el: press(id, t, null, () => { ctx.ui({ vu: id }); build(); }) })), shows = press('display', '', null, () => { const i = DISPLAYS.indexOf(display(ctx.tube())); ctx.ui({ tube: DISPLAYS[(i + 1) % DISPLAYS.length][0] }); build(); });
  body.append(part.back, h('div', { class: 'head' }, back, name, h('div', { class: 'tools' }, part.button)), h('div', { class: 'hall', onclick: e => { if (alone() && !e.target.closest('button, .amp, .deck')) away(); } }, part.about, h('div', { class: 'desk' }, part.lyrics, stand, hint)), figs);
  const unplug = cord(body.querySelector('.hall'), pocket.el, amp);
  let unit = null, look = { l: 0, r: 0, p: 0 }, heard = 0, running = 0, then = 0, quiet = ctx.player() ? performance.now() : -1e9, awake = !!ctx.player(), silent = 0, rest = 0;
  function build() { const digital = ctx.vu() === 'digital'; for (const k of keys) attr(k.el, 'aria-pressed', k.id === (digital ? 'digital' : 'needle')); amp.className = 'amp ' + (digital ? 'digital' : 'needles'); attr(box, 'data-look', digital ? 'digital' : 'needles'); pocket.dress(digital ? 'digital' : 'needles'); stage.dress(digital ? 'digital' : 'needles'); const [how, name] = display(ctx.tube()); raw(shows.firstChild, name); unit = digital ? spectrum(how) : needles(); unit.source(ctx.player(), ctx.song()?.quality); amp.replaceChildren(unit.el, power, ...digital ? [shows] : [], ...keys.map(k => k.el)); ctx.listen(); stack(); unit.move(look, .016, performance.now()); wake(); }
  function step(now) {
    if (then && now - then < 12) { running = requestAnimationFrame(step); return; }   // a fast monitor needs no more than this
    running = 0; const dt = Math.min(.1, then ? (now - then) / 1000 : .016), x = performance.now() - heard < 250 ? look : { l: 0, r: 0, p: 0 }; then = now; if (x.l + x.r > .0005) quiet = now;
    if (awake !== now - quiet < 5000) { awake = !awake; attr(amp, 'data-on', awake); } if (!(unit.move(x, dt, now) || awake)) then = 0; else if (ctx.vu() === 'digital') { clearTimeout(rest); rest = setTimeout(wake, 60); } else wake();   // the segments move with the sound, a needle glides in between
  }
  const wake = () => { running ||= requestAnimationFrame(step); };
  const stat = (id, label) => { const v = h('b'), t = h('span'); figs.append(h('button', { onclick: () => ctx.open(id) }, h('span', { text: label }), v, t)); return (value, more, lv) => { set(v, value); set(t, more); attr(t, 'data-level', lv || ''); }; };
  const cpu = stat('cpu', 'Processor'), gpu = discrete(x) ? stat('gpu', 'Graphics') : null, mem = stat('memory', 'Memory');
  attr(amp, 'data-on', awake); document.body.classList.add('solo'); build();
  const page = y => {
    const p = ctx.player(); if (p) raw(name, p); else set(name, 'All sound'); unit.source(p, ctx.song()?.quality); silent = p && ctx.song()?.playing && performance.now() - quiet > 4000 ? silent + 1 : 0; hint.hidden = silent < 3;
    const g = discrete(y); cpu(num(y.cpu.load) + '%', y.cpu.temp ? temp(y.cpu.temp) : '', level('cpu', y.cpu.temp)); if (g) gpu?.(num(g.load) + '%', temp(g.temp), level('gpu', g.temp)); mem(num(y.memory.used / y.memory.total * 100) + '%', '', '');
  };
  page.hear = x => { look = x; heard = performance.now(); if (x.l + x.r > .0005 || running) wake(); };
  page.song = song => { part.show(song); unit.source(ctx.player(), song?.quality); stack(); }; page.words = part.words; page.song(ctx.song()); const clock = setInterval(() => deck.tick(), 200);
  page.moved = () => { deck.tick(); part.moved(); };
  page.volume = x => deck.volume(x);
  page.stop = () => { part.stop(); unplug(); clearInterval(clock); document.body.classList.remove('solo'); clearTimeout(rest); cancelAnimationFrame(running); };
  return page;
}
