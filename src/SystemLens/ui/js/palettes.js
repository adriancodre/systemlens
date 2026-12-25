// Each palette names its materials: carbon (background), plate (panel), ink (text) and four domain hues.
// c1 processor, c2 memory, c3 graphics, c4 storage and network. Neighbouring hues stay apart for colour-blind readers;
// in the vivid ones every pair does. Phosphor is one hue on purpose and separates its domains by lightness.
export const PALETTES = {
  titanium:  { name: 'Burnt titanium', carbon: '#0f1215', plate: '#14171b', ink: '#e7eaee', c: ['#4f93d8', '#c8923a', '#9277d6', '#2fa38a'] },
  arctic:    { name: 'Arctic',         carbon: '#0c1216', plate: '#12181d', ink: '#e3edf2', c: ['#3f9fc4', '#c98a4a', '#7f86dd', '#4aa56a'] },
  racing:    { name: 'Racing green',   carbon: '#0c120e', plate: '#121813', ink: '#eae8dd', c: ['#2f9e6c', '#4c8fd0', '#c2963c', '#c4708f'] },
  rosso:     { name: 'Rosso',          carbon: '#130e0f', plate: '#191415', ink: '#f0e9e6', c: ['#d0564a', '#4f93d8', '#c2933a', '#9277d6'] },
  copper:    { name: 'Copper',         carbon: '#12100e', plate: '#1a1613', ink: '#efe9e2', c: ['#c8733a', '#a87bd0', '#7f9a38', '#2f9fbe'] },
  aluminium: { name: 'Aluminium',      carbon: '#d3d7db', plate: '#eef0f2', ink: '#171b20', c: ['#2468b4', '#a86a10', '#7650c0', '#007f66'], light: true },
  lime:      { name: 'Lime',           carbon: '#0b0e07', plate: '#11150b', ink: '#eff5e2', c: ['#b4ec1c', '#fa740e', '#9d5afb', '#15c8ef'] },
  blaze:     { name: 'Blaze orange',   carbon: '#100b08', plate: '#17110d', ink: '#f7ece4', c: ['#ff6a13', '#f7d64c', '#ff14b8', '#1e98f9'] },
  arcade:    { name: 'Arcade',         carbon: '#100a1c', plate: '#170f26', ink: '#f1eafc', c: ['#ff3d94', '#ffb32e', '#8f6bff', '#18c5d9'] },
  blueprint: { name: 'Blueprint',      carbon: '#0b2047', plate: '#0f2a58', ink: '#ecf3ff', c: ['#6fc3ff', '#f3b840', '#f05893', '#63feb9'] },
  phosphor:  { name: 'Phosphor',       carbon: '#030a05', plate: '#06120a', ink: '#c9ffd8', c: ['#4dff88', '#1fa850', '#c4ffd7', '#2fd36c'] },
  papaya:    { name: 'Papaya',         carbon: '#fbe3c8', plate: '#fff4e6', ink: '#2a160a', c: ['#d64500', '#0946c2', '#750b5b', '#068675'], light: true },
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
    carbon: p.carbon, plate: p.plate, ink: p.ink, c1, c2, c3, c4, c4b: mix(c4, p.ink, .5),
    ink2: mix(p.ink, p.plate, p.light ? .3 : .36), ink3: mix(p.ink, p.plate, p.light ? .42 : .52),
    line: mix(p.plate, p.ink, p.light ? .16 : .11), line2: mix(p.plate, p.ink, .24),
    well: mix(p.plate, p.light ? '#ffffff' : '#000000', p.light ? .5 : .28), raise: mix(p.plate, p.ink, p.light ? .07 : .065),
    warn: p.light ? '#9a6200' : '#e0a63a', crit: p.light ? '#b3261e' : '#ee6a5f', good: p.light ? '#0a7a43' : '#4fb477',
    light: !!p.light,
  });
  // Bright hues fill the core tiles more lightly, so the numbers on top stay legible.
  let load = .42; while (load > .12 && contrast(color.ink2, mix(color.well, c1, load)) < 3.6) load -= .02;
  root.style.setProperty('--load', load.toFixed(2));
  for (const [k, v] of Object.entries(color)) if (typeof v === 'string') root.style.setProperty('--' + k, v);
  root.style.colorScheme = p.light ? 'light' : 'dark';
  weave(p);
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
  document.documentElement.style.setProperty('--weave', `url(${cv.toDataURL()})`);
  document.documentElement.style.setProperty('--weave-size', `${c * n}px`);
}
