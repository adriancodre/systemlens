// The player on top of the meter when the two fill the screen: cover, title and how far it is on a small display, keys and the volume.
// Above the spectrum the display is fluorescent, with letters of segments, or of dots for what those cannot write, such as Cyrillic. Above
// the needles it is a dark dial with amber letters of dots and a low bar of dots, marked at every minute. The knob is the volume of Windows.
import { h, s, raw, attr, css } from './util.js';
import { controls, coverOf, engraved, seeker } from './song.js';
import { timeline, written } from './dots.js';

const SEG = { a: 'M1 0H9', b: 'M10 1V9', c: 'M10 11V19', d: 'M1 20H9', e: 'M0 11V19', f: 'M0 1V9', g: 'M1 10H4.4', j: 'M5.6 10H9', h: 'M1.4 1.8L4 8', i: 'M5 1V9', k: 'M8.6 1.8L6 8', l: 'M4 12L1.4 18.2', m: 'M5 11V19', n: 'M6 12L8.6 18.2', o: 'M5 20V20.1', p: 'M5 6V6.1', q: 'M5 14V14.1' };
const LETTERS = {
  A: 'abcefgj', B: 'abcdimj', C: 'adef', D: 'abcdim', E: 'adefgj', F: 'aefgj', G: 'acdefj', H: 'bcefgj', I: 'adim', J: 'bcde', K: 'efgkn', L: 'def', M: 'bcefhk', N: 'bcefhn', O: 'abcdef', P: 'abefgj', Q: 'abcdefn', R: 'abefgjn', S: 'acdfgj', T: 'aim', U: 'bcdef', V: 'efkl', W: 'bcefln', X: 'hkln', Y: 'hkm', Z: 'adkl',
  0: 'abcdef', 1: 'bck', 2: 'abdegj', 3: 'abcdj', 4: 'bcfgj', 5: 'acdfgj', 6: 'acdefgj', 7: 'abc', 8: 'abcdefgj', 9: 'abcdfgj', ' ': '', '-': 'gj', '+': 'gjim', '/': 'kl', '\\': 'hn', '(': 'kn', ')': 'hl', '[': 'adef', ']': 'abcd', '\'': 'k', '"': 'fi', ',': 'l', '.': 'o', ':': 'pq', '!': 'io', '?': 'abjm', '*': 'gjhkln', '=': 'dgj', '_': 'd', '&': 'adehikn', '#': 'bcdgjim', '$': 'acdfgjim', '%': 'cfkl',
};
/** The text as the segments can show it, or nothing when they cannot. */
const plain = text => { const t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’`´]/g, '\'').replace(/[“”„«»]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').toUpperCase(); return [...t].every(c => c in LETTERS) ? t : null; };
const letter = (ch, i) => s('g', { transform: `translate(${i * 16.5} 0)` }, Object.entries(SEG).filter(([k]) => k < 'o' || LETTERS[ch].includes(k)).map(([k, d]) => s('path', { d, class: LETTERS[ch].includes(k) ? 'lit' : 'off' })));

const DOT = '205 238 255';
/** Draws the text as dots, as high as the segments would be. */
export function dotted(text, width, height, ratio, color = DOT) {
  const rows = 26, c = h('canvas'), pen = h('canvas').getContext('2d', { willReadFrequently: true }), font = `600 ${rows * .86}px "Segoe UI", sans-serif`; pen.font = font;
  const full = Math.ceil(pen.measureText(text).width) + 2, pitch = Math.max(height / rows * .62, Math.min(height / rows, width / full)), cols = Math.min(full, Math.floor(width / pitch)); pen.canvas.width = cols; pen.canvas.height = rows; pen.font = font; pen.fillStyle = '#fff'; pen.textBaseline = 'alphabetic'; pen.fillText(text, 1, rows * .78);
  const a = pen.getImageData(0, 0, cols, rows).data, g = c.getContext('2d'), z = pitch * ratio; c.width = Math.round(cols * z); c.height = Math.round(rows * z);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const v = a[(y * cols + x) * 4 + 3] / 255; g.fillStyle = `rgb(${color} / ${(.05 + .95 * v ** .8).toFixed(2)})`; g.fillRect(x * z + z * .12, y * z + z * .12, z * .76, z * .76); }
  return { c, width: cols * pitch, height: rows * pitch };
}
/** A line of dots, finer ones for an alphabet that has no such letters. */
export function row(width, height, color, whole = 600) {
  const el = h('div', { style: `width:${(width / whole * 100).toFixed(1)}%;aspect-ratio:${width}/${height}` }); let was;
  return { el, write(words) { if (words === was) return; was = words; el.replaceChildren(); if (!words) return; let c = written(words, width, height, color); if (!c) { const fine = dotted(words, width, height, 2, color); c = fine.c; c.style.width = fine.width / width * 100 + '%'; } el.append(c); } };
}
/** The cover in the one color such a display has. */
function etched(img, side) {
  const n = 66, small = h('canvas', { width: n, height: n }).getContext('2d', { willReadFrequently: true }); small.imageSmoothingQuality = 'high'; small.drawImage(img, 0, 0, n, n);
  const d = small.getImageData(0, 0, n, n).data, light = Float32Array.from({ length: n * n }, (_, i) => .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]), sorted = [...light].sort((a, b) => a - b), low = sorted[Math.floor(n * n * .02)], high = Math.max(low + 24, sorted[Math.floor(n * n * .98)]);
  const c = h('canvas', { width: side, height: side }), g = c.getContext('2d'), z = side / n;
  for (let i = 0; i < n * n; i++) { const v = Math.min(1, Math.max(0, (light[i] - low) / (high - low))); g.fillStyle = `rgb(${DOT} / ${(.03 + .97 * v ** 1.25).toFixed(3)})`; g.fillRect(i % n * z + z * .08, Math.floor(i / n) * z + z * .1, z * .84, z * .8); }
  return c;
}

const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`, PARTS = 34;
// The front is 1150 x 206, its display 504 x 122 with the corner at 240, 42. The words begin at 369 and have room up to 729.
const LEFT = 369, WIDE = 360, KNOB = [1068, 116], text = (x, y, t, cls) => s('text', { x, y, class: cls }, t), stops = (...list) => list.map(([o, c, a]) => s('stop', { offset: o, 'stop-color': c, 'stop-opacity': a ?? 1 }));

function front(digital, brand, lamp, ...kids) {
  return s('svg', { viewBox: '0 0 1150 206', class: 'front', 'aria-hidden': 'true' },
    s('defs', {}, s('linearGradient', { id: 'tuner', x2: 0, y2: 1 }, digital ? stops([0, '#3b3733'], [.05, '#2d2a27'], [.85, '#262321'], [1, '#191715']) : stops([0, '#33302e'], [.04, '#1c1b1a'], [.3, '#161514'], [1, '#0f0f10'])), s('radialGradient', { id: 'warm', cx: .5, cy: 1.1, r: .8 }, stops([0, '#7a4412', .75], [.6, '#3a2008', .5], [1, '#120a04', 0]))),
    s('rect', { width: 1150, height: 206, rx: 5, fill: 'url(#tuner)' }), s('path', { d: 'M0 205H1150', stroke: '#000', 'stroke-width': 2 }), brand, text(1128, 37, digital ? 'DIGITAL STREAM PLAYER' : 'STEREO STREAM PLAYER', 'model'),
    s('rect', { x: 232, y: 35, width: 520, height: 136, rx: 7, fill: '#0b0a09', stroke: digital ? '#4d4843' : '#5d4a35', 'stroke-width': 1.4 }), s('rect', { x: 240, y: 42, width: 504, height: 122, rx: 3, fill: digital ? '#030405' : '#0e0804' }), !digital && s('rect', { x: 240, y: 42, width: 504, height: 122, rx: 3, fill: 'url(#warm)' }), kids, s('path', { d: 'M240 42H744L647 80H240Z', fill: '#fff', opacity: .02 }),
    text(42, 112, 'PLAY', 'cap'), s('circle', { cx: 42, cy: 131, r: 5, class: 'hole' }), lamp, text(102, 112, 'SENSOR', 'cap'), s('circle', { cx: 102, cy: 131, r: 9.5, fill: '#0b090c', stroke: '#000', 'stroke-width': 1.5 }), s('path', { d: 'M95.5 127A8 8 0 0 1 107 125', fill: 'none', stroke: '#fff', 'stroke-opacity': .16, 'stroke-width': 1.2 }), text(908, 60, 'PLAY / PAUSE', 'cap'), text(908, 122, 'SKIP / SEARCH', 'cap'), text(KNOB[0], 187, 'VOLUME', 'cap'), text(KNOB[0] - 48, 178, 'MIN', 'cap'), text(KNOB[0] + 48, 178, 'MAX', 'cap'),
    s('path', { class: 'scale', d: Array.from({ length: 11 }, (_, i) => { const a = (i * 27 - 135) * Math.PI / 180, p = r => `${(KNOB[0] + Math.sin(a) * r).toFixed(1)} ${(KNOB[1] - Math.cos(a) * r).toFixed(1)}`; return `M${p(56)}L${p(i % 5 ? 59 : 62)}`; }).join('') }));
}
/** The volume: a wide satin disc with a golden dot. It is turned with the finger, the wheel or the arrow keys, always from where it stands, so a touch cannot make it loud at once. */
function knob(turned) {
  let level = null, held = null, busy = -1e9;
  const disc = s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, s('defs', {}, s('linearGradient', { id: 'cap', x1: .12, y1: .05, x2: .85, y2: .95 }, stops([0, '#77716a'], [.35, '#4a4642'], [.75, '#272523'], [1, '#1a1918'])), s('linearGradient', { id: 'rim', x1: .1, y1: 0, x2: .9, y2: 1 }, stops([0, '#141313'], [.6, '#2b2825'], [1, '#8d7a5c']))),
    s('circle', { cx: 50, cy: 50, r: 49.5, fill: 'url(#rim)' }), s('circle', { cx: 50, cy: 50, r: 47, fill: '#0c0b0b' }), s('circle', { cx: 50, cy: 50, r: 44.5, fill: 'url(#cap)' }), s('circle', { cx: 50, cy: 50, r: 44, fill: 'none', stroke: '#fff', 'stroke-opacity': .1, 'stroke-width': .8 })), mark = h('i');
  const el = h('div', { class: 'knob', role: 'slider', tabindex: 0, 'aria-label': 'Volume', 'aria-valuemin': 0, 'aria-valuemax': 100, onclick: e => e.stopPropagation() }, disc, mark);
  const place = () => { mark.style.transform = `rotate(${((level ?? 30) * 2.7 - 135).toFixed(1)}deg)`; if (level != null) attr(el, 'aria-valuenow', Math.round(level)); };
  const by = d => { if (level == null) return; const was = Math.round(level); level = Math.min(100, Math.max(0, level + d)); busy = performance.now(); place(); if (Math.round(level) !== was) turned(Math.round(level), true); };
  const angle = e => { const q = el.getBoundingClientRect(); return Math.atan2(e.clientX - q.left - q.width / 2, q.top + q.height / 2 - e.clientY) * 180 / Math.PI; };
  el.addEventListener('pointerdown', e => { held = angle(e); try { el.setPointerCapture(e.pointerId); } catch { /* it has just been lifted */ } });
  el.addEventListener('pointermove', e => { if (held == null) return; const a = angle(e), d = (a - held + 540) % 360 - 180; held = a; by(d / 2.7); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, () => { held = null; });
  el.addEventListener('wheel', e => { e.preventDefault(); by(e.deltaY < 0 ? 2 : -2); }, { passive: false });
  el.addEventListener('keydown', e => { const d = { ArrowUp: 2, ArrowRight: 2, ArrowDown: -2, ArrowLeft: -2 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); by(d); } });
  place();
  return { el, set(x) { if (x == null || held != null || performance.now() - busy < 700 || x === Math.round(level ?? -1)) return; const first = level == null; level = x; place(); if (!first) turned(x, false); } };
}

export function songDeck(ctx) {
  const cover = h('div', { class: 'etched' }), lamp = s('circle', { cx: 42, cy: 131, r: 3.4, class: 'led amber' }), brand = s('text', { x: 22, y: 41 }), keys = controls(ctx, 'key '), level = knob((x, own) => { if (own) ctx.send('volume', x); tell(`Volume ${x}`); });
  const el = h('div', { class: 'deck', hidden: true, onclick: ctx.leave }); const bar = h('div', { class: 'seek' }), seek = seeker(bar, ctx); let song = null, kind, view = null, shown, said, second = -1, told = 0, name = '';
  /** The quality stands where such a device has its name; without it, the player that is heard. */
  function sign() { const q = engraved(song?.quality); raw(brand, q || name); attr(brand, 'y', q ? 37 : 41); attr(brand, 'class', q ? 'model first' : kind === 'digital' ? 'brand' : 'brand hand-written'); }
  /** Something else in the place of the artist, for a moment. */
  function tell(words) { if (!song || !view) return; clearTimeout(told); view.say(song.title, words); told = setTimeout(() => { told = 0; if (song) view.say(song.title, song.artist); }, 1600); }

  /** The fluorescent display. */
  function fluorescent() {
    const title = s('g', { transform: `translate(${LEFT} 56)` }), artist = s('g', { transform: `translate(${LEFT} 94)` }), time = s('g', { class: 'word', transform: `translate(${LEFT + 2} 138) skewX(-8) scale(.66)` }), total = s('g', { class: 'word', transform: `translate(${LEFT + WIDE - 45} 138) skewX(-8) scale(.66)` }), bar = Array.from({ length: PARTS }, (_, i) => s('rect', { x: LEFT + 62 + i * 7.1, y: 141, width: 5.1, height: 8 })), digits = (at, t) => at.replaceChildren(...[...t].map(letter));
    function line(at, words, height) {   // segments, smaller when it is long, or dots
      at.replaceChildren(); if (!words) return; let t = plain(words); const most = Math.floor(WIDE / (height / 21 * .58 * 16.5)); if (t?.length > most) t = t.slice(0, most - 3).trimEnd() + '...'; const size = t && Math.min(height / 21, WIDE / (t.length * 16.5));
      if (t) { at.append(s('g', { class: 'word', transform: `translate(${(height * .1).toFixed(1)} ${((height - size * 21) / 2).toFixed(1)}) skewX(-8) scale(${size.toFixed(3)})` }, [...t].map(letter))); return; }
      const dots = dotted(words, WIDE, height * 1.24, 3); at.append(s('image', { href: dots.c.toDataURL(), x: 0, y: (height - dots.height) / 2, width: dots.width, height: dots.height, class: 'glow' }));
    }
    return { kids: [title, artist, time, bar, total], over: [], say(a, b) { line(title, a, 26); line(artist, b, 18); }, length: ms => digits(total, ms ? clock(ms) : ''), at(ms, part) { digits(time, clock(ms)); bar.forEach((r, i) => attr(r, 'class', i < Math.round(part * PARTS) ? 'cell on' : 'cell')); }, picture: img => etched(img, 396) };
  }
  /** The dial: three lines of dots, the last one for the time. */
  function dial() {
    const title = row(600, 58, '255 200 112'), artist = row(600, 38, '226 160 82'), time = timeline(600, 38, '240 178 96'), words = h('div', { class: 'station', role: 'img' }, title.el, artist.el, h('div', {}, time.el)); let whole = '';
    return { kids: [], over: [words], say(a, b) { title.write(a); artist.write(b); attr(words, 'aria-label', [a, b].filter(Boolean).join(', ')); },
      length(ms) { whole = ms ? clock(ms) : ''; const [from, size] = time.length(ms, whole); css(bar, 'left', 32.09 + 31.3 * from + '%'); css(bar, 'width', 31.3 * size + '%'); },
      at(ms, part) { time.at(clock(ms), part); }, picture: img => h('img', { alt: '', src: img.src, draggable: 'false' }) };
  }
  return { el,
    dress(next, player) {
      const digital = next === 'digital'; name = !player ? 'SystemLens' : digital || player !== player.toUpperCase() ? player : player[0] + player.slice(1).toLowerCase(); if (next === kind) return;
      kind = next; view = digital ? fluorescent() : dial(); el.className = 'deck ' + kind; el.replaceChildren(front(digital, brand, lamp, view.kids), cover, ...view.over, bar, ...keys.buttons, level.el); css(bar, 'left', ''); css(bar, 'width', ''); shown = said = undefined;
    },
    show(next) {
      song = next; el.hidden = !song; if (!song) { shown = said = undefined; return; }
      const about = song.key + song.duration; if (said !== about) { said = about; clearTimeout(told); view.say(song.title, song.artist); view.length(song.duration); }
      sign(); seek(song); attr(lamp, 'data-on', !!song.playing); keys.show(song); level.set(ctx.volume());
      if (song.cover !== shown) { const src = shown = song.cover, look = view; cover.replaceChildren(); coverOf(src).then(img => { if (img && src === song?.cover && look === view) cover.replaceChildren(look.picture(img)); }); }
      second = -1; this.tick();
    },
    volume(x) { if (song) level.set(x); },
    tick() { if (!song) return; const at = Math.min(song.duration || Infinity, song.position + (song.playing ? performance.now() - song.since : 0)), now = Math.floor(at / 1000); if (now === second) return; second = now; view.at(at, song.duration ? at / song.duration : 0); } };
}
