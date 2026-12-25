// Each palette names its materials: carbon (background), plate (panel), ink (text) and four domain hues.
// c1 processor, c2 memory, c3 graphics, c4 storage and network. Neighbouring hues stay apart for colour-blind readers;
// in the vivid ones every pair does. net is the green for download and the red for upload; the red leans to rose, away from an alert. Phosphor is one hue on purpose and separates its domains by lightness.
const NET = [['#4fae7c', '#cf5a80'], ['#1f7f45', '#b0306a']];   // for palettes of the user's own, dark and light
export const PALETTES = {
  titanium:  { name: 'Burnt titanium', carbon: '#0f1215', plate: '#14171b', ink: '#e7eaee', c: ['#4f93d8', '#c8923a', '#9277d6', '#2fa38a'], net: ['#4fae7c', '#cf5a80'] },
  arctic:    { name: 'Arctic',         carbon: '#0c1216', plate: '#12181d', ink: '#e3edf2', c: ['#3f9fc4', '#c98a4a', '#7f86dd', '#4aa56a'], net: ['#4aa56a', '#cc5f84'] },
  racing:    { name: 'Racing green',   carbon: '#0c120e', plate: '#121813', ink: '#eae8dd', c: ['#2f9e6c', '#4c8fd0', '#c2963c', '#c4708f'], net: ['#3fae78', '#c95578'] },
  rosso:     { name: 'Rosso',          carbon: '#130e0f', plate: '#191415', ink: '#f0e9e6', c: ['#d0564a', '#4f93d8', '#c2933a', '#9277d6'], net: ['#5da865', '#cc4c78'] },
  copper:    { name: 'Copper',         carbon: '#12100e', plate: '#1a1613', ink: '#efe9e2', c: ['#c8733a', '#a87bd0', '#7f9a38', '#2f9fbe'], net: ['#8aa63c', '#c4527a'] },
  aluminium: { name: 'Aluminium',      carbon: '#d3d7db', plate: '#eef0f2', ink: '#171b20', c: ['#2468b4', '#a86a10', '#7650c0', '#007f66'], net: ['#1f7f45', '#b0306a'], light: true },
  lime:      { name: 'Lime',           carbon: '#0b0e07', plate: '#11150b', ink: '#eff5e2', c: ['#b4ec1c', '#fa740e', '#9d5afb', '#15c8ef'], net: ['#4fdc5a', '#ff3f86'] },
  blaze:     { name: 'Blaze orange',   carbon: '#100b08', plate: '#17110d', ink: '#f7ece4', c: ['#ff6a13', '#f7d64c', '#ff14b8', '#1e98f9'], net: ['#3ddc84', '#ff3d7a'] },
  arcade:    { name: 'Arcade',         carbon: '#100a1c', plate: '#170f26', ink: '#f1eafc', c: ['#ff3d94', '#ffb32e', '#8f6bff', '#18c5d9'], net: ['#35d98a', '#ff4a86'] },
  blueprint: { name: 'Blueprint',      carbon: '#0b2047', plate: '#0f2a58', ink: '#ecf3ff', c: ['#6fc3ff', '#f3b840', '#f05893', '#63feb9'], net: ['#63feb9', '#ff6f9c'] },
  phosphor:  { name: 'Phosphor',       carbon: '#030a05', plate: '#06120a', ink: '#c9ffd8', c: ['#4dff88', '#1fa850', '#c4ffd7', '#2fd36c'], net: ['#2fd36c', '#f0608c'] },
  papaya:    { name: 'Papaya',         carbon: '#fbe3c8', plate: '#fff4e6', ink: '#2a160a', c: ['#d64500', '#0946c2', '#750b5b', '#068675'], net: ['#1d7a3c', '#a8125c'], light: true },
};

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
export const luminance = h => { const [r, g, b] = hex(h).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };

const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
/** The text color that reads best on a fill: the wanted one if it is clear enough, otherwise light or dark. */
export const readable = (fill, want) => want && contrast(want, fill) >= 4.5 ? want : [color.ink, color.carbon, '#ffffff', '#0a0c0e'].reduce((a, b) => contrast(b, fill) > contrast(a, fill) * 1.15 ? b : a);

export const color = {};   // resolved values for the canvas charts

export function resolvePalette(settings) {
  if (settings.palette !== 'custom') return PALETTES[settings.palette] ?? PALETTES.titanium;
  const own = settings.custom ?? {}, base = PALETTES.titanium, plate = own.plate ?? base.plate, light = luminance(plate) > .25;
  return { name: 'Custom', plate, light, carbon: mix(plate, '#000000', light ? .16 : .25), ink: light ? '#171b20' : '#e9ecef', c: own.c ?? base.c };
}

export function applyPalette(settings) {
  const p = resolvePalette(settings), root = document.documentElement;
  const [c1, c2, c3, c4] = p.c;
  Object.assign(color, {
    carbon: p.carbon, plate: p.plate, ink: p.ink, c1, c2, c3, c4, c4b: mix(c4, p.ink, .5), dn: (p.net ?? NET[+!!p.light])[0], up: (p.net ?? NET[+!!p.light])[1],
    ink2: mix(p.ink, p.plate, p.light ? .3 : .36), ink3: mix(p.ink, p.plate, p.light ? .42 : .52),
    line: mix(p.plate, p.ink, p.light ? .16 : .11), line2: mix(p.plate, p.ink, .24),
    well: mix(p.plate, p.light ? '#ffffff' : '#000000', p.light ? .5 : .28), raise: mix(p.plate, p.ink, p.light ? .07 : .065),
    warn: p.light ? '#9a6200' : '#e0a63a', crit: p.light ? '#b3261e' : '#ee6a5f', good: p.light ? '#0a7a43' : '#4fb477',
    light: !!p.light,
  });
  // Bright hues fill the core tiles more lightly, so the numbers on top stay legible.
  let load = .42; while (load > .12 && contrast(color.ink2, mix(color.well, c1, load)) < 3.6) load -= .02;
  root.style.setProperty('--load', load.toFixed(2));
  // Outlines of the drawings: a true gray in every palette, stepped away from the background until it is just clear enough to see.
  let g = p.light ? 255 : 0; const gray = () => '#' + g.toString(16).padStart(2, '0').repeat(3); if (p.light) while (g > 0 && contrast(gray(), p.carbon) < 2 || luminance(gray()) > luminance(p.carbon)) g -= 3; else while (contrast(gray(), p.carbon) < 2.5 || luminance(gray()) < luminance(p.carbon)) g += 3;
  root.style.setProperty('--trace', gray());
  for (const [k, v] of Object.entries(color)) if (typeof v === 'string') root.style.setProperty('--' + k, v);
  root.style.colorScheme = p.light ? 'light' : 'dark';
  const [url, w, hh] = pattern(p, settings.pattern); root.style.setProperty('--weave', url); root.style.setProperty('--weave-size', w ? `${w}px ${hh}px` : 'cover'); root.dataset.pattern = settings.pattern;
}

/** What the dashboard is laid out on. All but the carbon fibre are line drawings, kept faint enough to read over. */
export const PATTERNS = { traces: 'Signal paths', lens: 'Lens', contour: 'Contour lines', light: 'Soft light', iso: 'Isometric grid', circuit: 'Circuit board', hex: 'Honeycomb', steel: 'Perforated steel', carbon: 'Carbon fiber' };

// One drawing for the whole screen, so nothing repeats behind the figures. Coordinates are those of a 1920 x 1080 screen.
const ringAt = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, polar = (cx, cy, r, a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
const SCENES = {
  light: () => '',
  lens(draw) {   // the iris of the logo, seen large and off center
    const cx = 1290, cy = 640, ticks = (n, r, len) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return `M${polar(cx, cy, r, a)}L${polar(cx, cy, r + len(i), a)}`; }).join('');
    const blades = Array.from({ length: 8 }, (_, i) => { const a = i / 8 * 2 * Math.PI; return `M${polar(cx, cy, 210, a)}L${polar(cx, cy, 520, a + 1.06)}`; }).join('');
    return draw([210, 520, 560, 900, 1290].map(r => ringAt(cx, cy, r)).join(''), .075, 1.5) + draw(blades, .075, 1.5) + draw(ticks(120, 574, i => i % 10 ? 10 : 24), .1, 1.5) + draw(ticks(180, 914, i => i % 15 ? 8 : 20), .07, 1.5);
  },
  contour(draw) {   // height lines around one summit; the shape turns and calms down as it widens
    const line = k => { const r = 34 + k * 50, f = k / 26; return Array.from({ length: 121 }, (_, i) => { const a = i / 120 * 2 * Math.PI, w = 1 + .2 * Math.sin(2 * a + .9 + f * 1.4) + .1 * Math.sin(3 * a - 1.2 + f * 2) + .045 * Math.sin(5 * a + .4 - f * 2.4); return (i ? 'L' : 'M') + polar(1350, 660, r * w, a); }).join('') + 'Z'; };
    const all = Array.from({ length: 32 }, (_, k) => k); return draw(all.filter(k => k % 5).map(line).join(''), .055, 1.4) + draw(all.filter(k => k % 5 === 0).map(line).join(''), .1, 1.6);
  },
  traces(draw, p, ink) {   // a few wide bundles, each running its own way
    const bundle = (pts, n, gap) => Array.from({ length: n }, (_, k) => { const o = (k - (n - 1) / 2) * gap, dir = pts.slice(1).map(([x, y], i) => { const dx = x - pts[i][0], dy = y - pts[i][1], l = Math.hypot(dx, dy); return [dx / l, dy / l]; });
      return pts.map(([x, y], i) => { const u = dir[Math.max(0, i - 1)], v = dir[Math.min(dir.length - 1, i)], m = o / (1 + u[0] * v[0] + u[1] * v[1]); return [x - (u[1] + v[1]) * m, y + (u[0] + v[0]) * m]; }); });
    const lines = [bundle([[-20, 940], [520, 940], [900, 560], [1500, 560], [1960, 100]], 7, 20), bundle([[1180, 1100], [1180, 960], [1420, 720], [1960, 720]], 5, 20), bundle([[470, -20], [470, 470]], 4, 14), bundle([[1130, -20], [1130, 470]], 3, 14)];   // these two end between the rows of figures
    const ends = [...lines[2], ...lines[3]].map(l => l.at(-1));
    return draw(lines.flat().map(l => 'M' + l.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L')).join(''), .058, 1.8) + ends.map(([x, y]) => `<circle cx='${x.toFixed(1)}' cy='${y.toFixed(1)}' r='4.5' fill='${p.carbon}' stroke='${ink(.1)}' stroke-width='2'/>`).join('');
  },
};
function whole(p, kind, bold) {   // bold: for the small sample in the settings
  const ink = t => mix(p.carbon, p.ink, t * (p.light ? 1.25 : 1)), draw = (d, t, w) => `<path d='${d}' stroke='${ink(t * (bold ? 2.5 : 1))}' stroke-width='${w * (bold ? 5 : 1)}'/>`;
  const glow = `<defs><radialGradient id='g' cx='.68' cy='.6' r='.75'><stop offset='0' stop-color='${mix(p.carbon, p.light ? '#ffffff' : p.ink, p.light ? .35 : .05)}'/><stop offset='1' stop-color='${p.carbon}'/></radialGradient></defs><rect width='1920' height='1080' fill='url(#g)'/>`;
  return [`url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1920 1080' preserveAspectRatio='xMidYMid slice' fill='none' stroke-linejoin='round'>${glow}${SCENES[kind](draw, p, ink)}</svg>`)}")`];
}
export function pattern(p, kind, bold) {
  if (kind === 'carbon') return weave(p);
  const ink = t => mix(p.carbon, p.ink, t * (p.light ? 1.25 : 1)), draw = (d, t, w = 1) => `<path d='${d}' stroke='${ink(t)}' stroke-width='${w}'/>`;
  const tile = (w, hh, body) => [`url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${hh}' fill='none' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`)}")`, w, hh];
  if (kind === 'iso') return tile(70, 40, draw('M0 0L70 40M0 40L70 0M.5 0V40M35.5 0V40', .05));
  if (kind === 'hex') return tile(28, 48.5, draw('M14 0V8.08L28 16.17V32.33L14 40.42V48.5M14 8.08L0 16.17V32.33L14 40.42', .065));
  if (kind === 'steel') return tile(16, 16, [[4, 4], [12, 12]].map(([x, y]) => `<circle cx='${x}' cy='${y}' r='2.7' fill='${mix(p.carbon, '#000000', p.light ? .16 : .55)}'/><path d='M${x - 2.6} ${y + .9}A2.8 2.8 0 0 0 ${x + 2.6} ${y + .9}' stroke='${p.light ? mix(p.carbon, '#ffffff', .6) : ink(.13)}'/>`).join(''));
  if (kind === 'circuit') {
    const via = [[76, 118], [104, 150], [40, 86], [172, 104], [200, 132], [136, 196], [228, 84], [20, 204], [118, 30], [168, 226]];
    return tile(240, 240, draw('M0 40H52L76 64H150L174 40H240M0 50H48L72 74H154L178 50H240M0 60H44L68 84H158L182 60H240M76 118V146L60 162V240M60 0V20L72 32H118M104 150V170L70 204V240M70 0V14L78 22M40 86V120L0 160M240 160L212 188V240M212 0V18L200 30M172 104V132L148 156V184L136 196M200 132V166L168 198V226M228 84V112L200 132M20 204H0M240 204H226L222 200M182 60M190 104H240M0 104H22L40 86', .07, 1.6)
      + via.map(([x, y]) => `<circle cx='${x}' cy='${y}' r='3.6' fill='${p.carbon}' stroke='${ink(.12)}' stroke-width='1.8'/>`).join(''));
  }
  return whole(p, SCENES[kind] ? kind : 'traces', bold);
}

// 2/2 twill carbon fibre: every tow floats over two and under two, shifted one cell per row, which draws the diagonal ribs.
function weave(p) {
  const c = 8, n = 4, dpr = Math.max(1, Math.round(devicePixelRatio)), cv = document.createElement('canvas');
  cv.width = cv.height = c * n * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const deep = mix(p.carbon, '#000000', p.light ? .09 : .5), weft = mix(p.carbon, p.light ? '#ffffff' : p.ink, p.light ? .22 : .085), warp = mix(p.carbon, p.light ? '#000000' : p.ink, p.light ? .05 : .03);
  g.fillStyle = deep; g.fillRect(0, 0, c * n, c * n);
  const tow = (x, y, w, hh, tone, across) => {   // one float: rounded across its width, dipping at both ends
    for (const ox of [-n * c, 0, n * c]) for (const oy of [-n * c, 0, n * c]) {
      const X = x + ox, Y = y + oy, a = across ? g.createLinearGradient(0, Y, 0, Y + hh) : g.createLinearGradient(X, 0, X + w, 0);
      a.addColorStop(0, deep); a.addColorStop(.2, mix(tone, deep, .25)); a.addColorStop(.45, tone); a.addColorStop(.8, mix(tone, deep, .35)); a.addColorStop(1, deep);
      g.fillStyle = a; g.fillRect(X, Y, w, hh);
      const e = across ? g.createLinearGradient(X, 0, X + w, 0) : g.createLinearGradient(0, Y, 0, Y + hh), k = p.light ? .05 : .4;
      e.addColorStop(0, `rgba(0,0,0,${k})`); e.addColorStop(.3, 'rgba(0,0,0,0)'); e.addColorStop(.7, 'rgba(0,0,0,0)'); e.addColorStop(1, `rgba(0,0,0,${k})`);
      g.fillStyle = e; g.fillRect(X, Y, w, hh);
    }
  };
  for (let i = 0; i < n; i++) { tow(i * c, ((i + 1) % n) * c, c, 2 * c, warp, false); }
  for (let i = 0; i < n; i++) { tow(((i + 3) % n) * c + 2 * c, i * c, 2 * c, c, weft, true); }
  return [`url(${cv.toDataURL()})`, c * n, c * n];
}
