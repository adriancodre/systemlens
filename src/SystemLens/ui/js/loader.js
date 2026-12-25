import { h, s, set } from './util.js';
import { color, mix } from './palettes.js';

// The launch screen is a lens iris. It opens a little with every group of sensors found, then all the way onto the dashboard.
const STEPS = ['Windows', 'Counters', 'Sensors', 'Processor', 'Graphics', 'Memory', 'Motherboard', 'Controllers', 'Storage', 'Network'];
const LISTED = ['Windows', 'Processor', 'Graphics', 'Motherboard', 'Storage', 'Network'];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, R0 = 170;

export function createLoader(root) {
  const blades = Array.from({ length: 6 }, () => s('path')), rim = s('circle', { class: 'rim' }), ticks = s('g', { class: 'ticks' });
  for (let i = 0; i < 72; i++) { const a = i * Math.PI / 36 - Math.PI / 2, l = i % 6 ? 7 : 14; ticks.append(s('path', { d: `M${Math.cos(a) * (R0 + 14)} ${Math.sin(a) * (R0 + 14)}L${Math.cos(a) * (R0 + 14 + l)} ${Math.sin(a) * (R0 + 14 + l)}` })); }
  const svg = s('svg', { class: 'iris', 'aria-hidden': 'true' }, ticks, blades, rim), cloth = h('div', { class: 'cloth' });
  const rows = Object.fromEntries(LISTED.map(n => [n, h('dd')]));
  const words = h('div', { class: 'words' }, h('h1', { text: 'SystemLens' }), h('dl', {}, LISTED.map(n => [h('dt', { text: n }), rows[n]])));
  const el = h('div', { id: 'loader', role: 'status', 'aria-label': 'Starting SystemLens' }, cloth, svg, words); root.append(el);

  const born = performance.now(); let cx, cy, open = .04, target = .04, ring = R0, seen = new Set(), raf, finished;
  function place() { cx = innerWidth / 2; cy = innerHeight * .4; svg.setAttribute('viewBox', `${-cx} ${-cy} ${innerWidth} ${innerHeight}`); draw(); }
  function draw() {
    const r = ring * open, turn = (1 - open) * 1.1, p = (a, q) => `${(Math.cos(a) * q).toFixed(1)} ${(Math.sin(a) * q).toFixed(1)}`;
    blades.forEach((b, i) => {
      const a = turn + i * Math.PI / 3, n = a + Math.PI / 3;
      b.setAttribute('d', `M${p(a, r)}L${p(a + 1.12, ring)}A${ring} ${ring} 0 0 1 ${p(n + 1.12, ring)}L${p(n, r)}Z`);
      b.setAttribute('fill', mix(color.plate, color.ink, .05 + .11 * (.5 + .5 * Math.cos(a - 2.2))));   // light falls from the upper left
    });
    const lit = Math.round((target - .04) / .44 * 72); [...ticks.children].forEach((t, i) => t.classList.toggle('lit', i < lit)); rim.setAttribute('r', ring); ticks.style.opacity = ring > R0 + 1 ? 0 : 1;
    const k = `M0 0H${innerWidth}V${innerHeight}H0ZM${cx + ring} ${cy}A${ring} ${ring} 0 1 0 ${cx - ring} ${cy}A${ring} ${ring} 0 1 0 ${cx + ring} ${cy}Z`;
    cloth.style.clipPath = ring > R0 + 1 ? `path(evenodd, "${k}")` : '';
  }
  function run() { open += (target - open) * .12; draw(); raf = Math.abs(target - open) > .001 ? requestAnimationFrame(run) : 0; }
  addEventListener('resize', place); place();

  return {
    step(name, found) {
      if (!found) return;
      seen.add(name); target = .04 + .44 * seen.size / STEPS.length;
      if (rows[name] && found !== '-') { set(rows[name], found); rows[name].classList.add('in'); }
      if (still) { open = target; draw(); } else if (!raf) raf = requestAnimationFrame(run);
    },
    async finish(minimum = 1900) {
      if (finished) return; finished = true;
      await new Promise(r => setTimeout(r, Math.max(250, minimum - (performance.now() - born))));
      cancelAnimationFrame(raf); el.classList.add('leaving');
      if (!still) {
        await new Promise(r => setTimeout(r, 180));
        svg.classList.add('through');
        const far = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy)) * 1.2, t0 = performance.now(), o0 = open;
        await new Promise(done => (function go(now) {
          const t = Math.min(1, Math.max(0, (now - t0) / 950)), e = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
          open = o0 + (.92 - o0) * e; ring = R0 + (far - R0) * e ** 1.6; draw(); t < 1 ? requestAnimationFrame(go) : done();
        })(t0));
      }
      removeEventListener('resize', place); el.remove();
    },
  };
}
