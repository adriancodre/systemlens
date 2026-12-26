// Letters of dots, five wide and seven high as on old displays, for the player above the needles. Two hex digits are one column, its top dot
// is the lowest bit and the highest bit hangs below the line. Accents are added to the letters, so those of most Latin alphabets are here.
import { h } from './util.js';

const GLYPHS = {
  A: '7c1211127c', B: '7f49494936', C: '3e41414122', D: '7f4141413e', E: '7f49494941', F: '7f09090901', G: '3e4149497a', H: '7f0808087f', I: '417f41', J: '2040413f01', K: '7f08142241', L: '7f40404040', M: '7f020c027f',
  N: '7f0408107f', O: '3e4141413e', P: '7f09090906', Q: '3e4151215e', R: '7f09192946', S: '2649494932', T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '3f4038403f', X: '6314081463', Y: '0708700807', Z: '6151494543',
  a: '2054545478', b: '7f48444438', c: '3844444428', d: '384444487f', e: '3854545418', f: '087e0902', g: '18a4a4a47c', h: '7f08040478', i: '447d40', j: '80847d', k: '7f102844', l: '417f40', m: '7c04780478',
  n: '7c08040478', o: '3844444438', p: 'fc24242418', q: '18242424fc', r: '7c08040408', s: '4854545424', t: '043f444020', u: '3c4040207c', v: '1c2040201c', w: '3c4030403c', x: '4428102844', y: '1ca0a0a07c', z: '4464544c44',
  0: '3e4141413e', 1: '427f40', 2: '6251494946', 3: '2241494936', 4: '1814127f10', 5: '2745454539', 6: '3c4a494930', 7: '0171090503', 8: '3649494936', 9: '064949291e', ' ': '000000', '!': '5f', '"': '07000007', '#': '147f147f14',
  $: '242a7f2a12', '%': '2313086462', '&': '3649552250', '\'': '07', '(': '1c2241', ')': '41221c', '*': '14083e0814', '+': '08083e0808', ',': '8060', '-': '080808', '.': '6060', '/': '2010080402', ':': '24', ';': '8066', '<': '08142241',
  '=': '14141414', '>': '41221408', '?': '0201510906', '@': '3e415d551e', '[': '7f4141', '\\': '0204081020', ']': '41417f', '^': '0402010204', _: '4040404040', '{': '083641', '|': '7f', '}': '413608', '~': '0804081008',
  '…': '4000400040', '·': '1818', '°': '06090906', '×': '2214081422', '¿': '3048454020', '¡': '7d', '€': '143e555541', '£': '487e494942', ß: 'fe09494936', ı: '447c40', Æ: '7e097f4949', æ: '20547c5458', Ø: '5e5149453d', ø: '5864544c34', Ł: '107f444040', ł: '517f44', Đ: '087f4941413e', đ: '3844464a7f02',
};
/** Accents: column and row of each dot, above a letter without its own height; the last three hang below. */
const MARKS = { '\u0300': [[1, 0], [2, 1]], '\u0301': [[3, 0], [2, 1]], '\u0302': [[2, 0], [1, 1], [3, 1]], '\u0303': [[1, 0], [2, 0], [4, 0], [0, 1], [3, 1]], '\u0304': [[1, 1], [2, 1], [3, 1]], '\u0306': [[0, 0], [4, 0], [1, 1], [2, 1], [3, 1]], '\u0307': [[2, 1]], '\u0308': [[1, 1], [3, 1]], '\u030a': [[2, 0], [1, 1], [3, 1], [2, 2]], '\u030b': [[2, 0], [1, 1], [4, 0], [3, 1]], '\u030c': [[1, 0], [3, 0], [2, 1]], '\u0326': [[2, 11]], '\u0327': [[2, 11]], '\u0328': [[3, 10], [4, 11]] };
const ROWS = 12, ABOVE = 3, LEAN = .2;

/** The text column by column, or nothing when a letter is not among these. */
function columns(text) {
  const all = [];
  for (const whole of text) {
    const [base, ...marks] = whole.normalize('NFD'), code = GLYPHS[whole] ?? GLYPHS[base]; if (!code || !GLYPHS[whole] && marks.some(m => !MARKS[m])) return null;
    let cell = code.match(/../g).map(x => parseInt(x, 16) << ABOVE);
    if (marks.length && !GLYPHS[whole]) {
      const low = /[^A-Zbdfhklt]/.test(base), wide = Math.max(5, cell.length), side = wide - cell.length >> 1; cell = Array.from({ length: wide }, (_, i) => cell[i - side] ?? 0);
      if (/[ij]/.test(base) && marks.some(m => MARKS[m][0][1] < 10)) cell = cell.map(c => c & ~(1 << ABOVE));   // an accent takes the place of the dot
      for (const m of marks) for (const [x, y] of MARKS[m]) cell[x] |= 1 << (y < 10 && low ? y + 2 : y);
    }
    all.push(...cell, 0);
  }
  return all;
}

/** The text in leaning dots on a canvas of that size, smaller when it is long and cut when it is longer still. Nothing when it cannot be written so. */
export function written(text, width, height, color, bare = false) {
  text = text.normalize('NFC').replace(/[‘’`´]/g, '\'').replace(/[“”„«»]/g, '"').replace(/[‐‑–—]/g, '-').replace(/•/g, '·').replace(/\s/g, ' '); let on = columns(text); if (!on) return null;
  const full = height / ROWS, pitch = Math.max(full * .7, Math.min(full, width / (on.length + ROWS * LEAN))), room = Math.floor(width / pitch - ROWS * LEAN);
  while (on.length - 1 > room && text) { text = text.slice(0, -1).trimEnd(); on = columns(text + '…'); }
  const c = h('canvas'); if (bare) { const all = Math.min(room, on.length - 1); paint(c, (all + ROWS * LEAN) * pitch, height, pitch, all, color, [[1, (x, y) => on[x] >> y & 1]]); return c; }   // only the letters, no wider than they are
  paint(c, width, height, pitch, room, color, [[.05, (x, y) => !(on[x] >> y & 1)], [1, (x, y) => on[x] >> y & 1]]); return c;
}

/** Whether the text goes into that width at its full size. Letters that are not here count as five dots. */
export const fits = (text, width, height) => (columns(text)?.length ?? text.length * 8) <= width / height * ROWS - ROWS * LEAN;

/** Fills a canvas of that size with leaning columns of dots, each kind with its own strength. */
function paint(c, width, height, pitch, count, color, kinds) {
  const scale = 2, z = pitch * scale, top = (height * scale - ROWS * z) / 2, g = c.getContext('2d'); c.width = Math.round(width * scale); c.height = Math.round(height * scale);
  for (const [light, has] of kinds) {
    const dots = new Path2D(); for (let x = 0; x < count; x++) for (let y = 0; y < ROWS; y++) if (has(x, y)) { const at = (x + .5 + (ROWS - y) * LEAN) * z, down = top + (y + .5) * z; dots.moveTo(at + z * .42, down); dots.arc(at, down, z * .42, 0, 7); }
    g.fillStyle = `rgb(${color} / ${light})`; g.fill(dots);
  }
}

/** A line of dots for the song: the time that has passed, a low bar that lights up with it and is marked at every minute, and the length. */
export function timeline(width, height, color) {
  const el = h('canvas'), pitch = height / ROWS, count = Math.floor(width / pitch - ROWS * LEAN), figures = t => [...t].flatMap(d => { const cell = GLYPHS[d].match(/../g).map(x => parseInt(x, 16) << ABOVE); return [...(d === '1' ? [0, ...cell, 0] : cell), 0]; }).slice(0, -1);
  let total = [], from = 0, size = 0, marks = new Set();
  return { el,
    /** Sets the length and tells where the bar begins and how wide it is, as parts of the whole line. */
    length(ms, words) {
      total = words ? figures(words) : []; from = total.length + 5; size = words ? count - 2 * from : 0; const minute = size * 60000 / ms, step = [1, 5, 10, 30, 60].find(n => n * minute >= 6) ?? 120;
      marks = new Set(); for (let n = step; words && n * 60000 < ms - 5000; n += step) marks.add(from + Math.round(n * minute)); return [(from + 6 * LEAN) * pitch / width, size * pitch / width];
    },
    at(words, part) {
      const now = figures(words), lit = from + Math.round(part * size), bar = (x, y) => x >= from && x < from + size && (y > 4 && y < 8 || marks.has(x) && y > 3 && y < 9), figure = (x, y) => (now[x] ?? total[x - count + total.length]) >> y & 1;
      paint(el, width, height, pitch, count, color, [[.05, (x, y) => !bar(x, y) && !figure(x, y)], [.17, (x, y) => x >= lit && bar(x, y) && !marks.has(x)], [.42, (x, y) => x >= lit && bar(x, y) && marks.has(x)], [1, (x, y) => figure(x, y) || x < lit && bar(x, y)]]);
    } };
}
