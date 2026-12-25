import { color } from './palettes.js';
import { h, tr } from './util.js';

// Rolling history shared by every chart. One array per series, all the same length as `times`.
export const history = { times: [], series: {}, limit: 3600 };
export function pushHistory(t, values) {
  history.times.push(t);
  for (const k in values) if (!history.series[k]) history.series[k] = new Array(history.times.length - 1).fill(null);
  for (const k in history.series) history.series[k].push(values[k] ?? null);
  if (history.times.length > history.limit + 120) {
    const cut = history.times.length - history.limit;
    history.times.splice(0, cut); for (const k in history.series) history.series[k].splice(0, cut);
  }
}
/** Highest value of a series in the time the charts show. */
export function highest(key) { const a = history.series[key], n = history.times.length, from = history.times[n - 1] - view.window * 1000; let top = null; if (a) for (let i = n - 1; i >= 0 && history.times[i] >= from; i--) if (a[i] != null && (top == null || a[i] > top)) top = a[i]; return top; }
/** A top for a chart that lets the few wildest readings run out of it, so a menu or a loading screen does not flatten the rest. */
export function usual(key, floor) { const a = history.series[key], n = history.times.length, from = history.times[n - 1] - view.window * 1000, v = []; if (a) for (let i = n - 1; i >= 0 && history.times[i] >= from; i--) if (a[i] != null) v.push(a[i]); v.sort((x, y) => x - y); return Math.max(floor, (v[Math.floor(v.length * .9)] ?? 0) * 1.25); }
/** Load of every core over the last minute; two threads of one core count as one. */
export const cores = [];
export function pushCores(threads, count) { const per = Math.max(1, Math.round(threads.length / (count || 1))); cores.push(Array.from({ length: Math.ceil(threads.length / per) }, (_, i) => { const t = threads.slice(i * per, i * per + per); return t.reduce((a, b) => a + b, 0) / t.length; })); if (cores.length > 60) cores.shift(); }
export function loadHistory(data) { history.times = data.times; history.series = data.series; }

const nice = v => { const p = 10 ** Math.floor(Math.log10(v)), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
const niceBytes = v => { let u = 1; while (v >= 1000) { v /= 1024; u *= 1024; } return nice(Math.max(v, 1)) * u; };

const charts = new Set();
export const redrawAll = () => { for (const c of charts) if (!c.canvas.isConnected) charts.delete(c); else if (!c.canvas.closest('.away')) c.draw(); };
export const view = { window: 300 };

/**
 * series: [{ key, color, label, down }], `down` mirrors the series below the baseline.
 * options: max (fixed; may change with the reading), floor (smallest automatic max), bytes, format, axis, window, plain (no grid, heavier line)
 */
export class Chart {
  constructor(series, options = {}) {
    this.series = series; this.o = options;
    this.canvas = h('canvas', { 'aria-hidden': 'true' });
    this.tip = h('div', { class: 'tip', hidden: true });
    this.el = h('div', { class: 'chart' + (options.class ? ' ' + options.class : '') }, this.canvas, this.tip);
    new ResizeObserver(() => this.draw()).observe(this.el);
    this.el.addEventListener('pointermove', e => { this.hover = e.offsetX; this.draw(); });
    this.el.addEventListener('pointerleave', () => { this.hover = null; this.tip.hidden = true; this.draw(); });
    charts.add(this);
  }

  draw() {
    const W = this.el.clientWidth, H = this.el.clientHeight; if (W < 8 || H < 8) return;
    const dpr = devicePixelRatio, cv = this.canvas, g = cv.getContext('2d');
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);

    const { times } = history, n = times.length, span = (this.o.window ?? view.window) * 1000;
    const end = n ? times[n - 1] : 0, from = end - span;
    let i0 = n; while (i0 > 0 && times[i0 - 1] >= from) i0--;
    if (i0 > 0) i0--;

    const mirrored = this.series.some(x => x.down), up = this.o.plain && !this.o.max ? .76 : .5, foot = this.o.axis ? 20 : 0;
    let max = this.o.max;
    if (!max) {
      let peak = this.o.floor ?? 1;
      for (const { key, down } of this.series) { const a = history.series[key], k = down && this.o.plain ? up / (1 - up) : 1; if (a) for (let i = i0; i < n; i++) if (a[i] * k > peak) peak = a[i] * k; }
      max = this.o.bytes ? niceBytes(peak) : nice(peak);
    }
    this.max = max;
    const f = this.o.format ?? (v => String(Math.round(v))), label = v => f(v).replace(/\.0+(?= )|(\.\d*?)0+(?= )/, '$1');
    let axis = 0;
    if (this.o.axis) { g.font = '12px Saira'; axis = Math.ceil(Math.max(...[1, .75, .5, .25].map(k => g.measureText(label(max * k)).width))) + 10; }
    const top = 1.5, bottom = H - foot - 1.5, base = mirrored ? top + (bottom - top) * up : bottom, half = base - top;
    const X = t => axis + (t - from) / span * (W - axis - (this.o.plain ? 8 : 1)), Y = (v, down) => down ? base + v / max * half : base - v / max * half;

    // grid: solid hairlines, one step off the surface
    g.strokeStyle = color.line; g.lineWidth = 1; g.beginPath();
    const rows = mirrored ? [top, base, bottom] : (this.o.axis ? [0, .25, .5, .75, 1] : [0, .5, 1]).map(f => top + (bottom - top) * f);
    for (const y of rows) { g.moveTo(axis, Math.round(y) + .5); g.lineTo(W, Math.round(y) + .5); }
    if (!this.o.plain) g.stroke();
    if (this.o.axis) {
      g.fillStyle = color.ink3; g.font = '12px Saira'; g.textAlign = 'right'; g.textBaseline = 'middle';
      rows.forEach(y => g.fillText(label(mirrored ? Math.abs(base - y) / half * max : (bottom - y) / (bottom - top) * max), axis - 8, Math.min(Math.max(y, 7), bottom - (mirrored ? 6 : 0))));
      g.textBaseline = 'alphabetic';
      for (let k = 0; k <= 5; k++) {
        const sec = span / 1000 * (1 - k / 5); g.textAlign = k === 0 ? 'left' : k === 5 ? 'right' : 'center';
        g.fillText(k === 5 ? tr('now') : sec >= 60 ? `${+(sec / 60).toFixed(1)} min` : `${sec} s`, axis + (W - axis) * k / 5, H - 3);
      }
    }

    for (const sr of this.series) {
      const a = history.series[sr.key]; if (!a) continue;
      const c = color[sr.color] ?? sr.color;
      let open = false, startX = 0, lastX = 0;
      const line = new Path2D(), area = new Path2D();
      for (let i = i0; i < n; i++) {
        const v = a[i];
        if (v == null) { if (open) { area.lineTo(lastX, base); area.lineTo(startX, base); open = false; } continue; }
        const x = X(times[i]), y = Y(Math.min(v, max), sr.down);
        if (!open) { line.moveTo(x, y); area.moveTo(x, base); area.lineTo(x, y); startX = x; open = true; } else { line.lineTo(x, y); area.lineTo(x, y); }
        lastX = x;
      }
      if (open) { area.lineTo(lastX, base); area.lineTo(startX, base); }
      g.save(); g.beginPath(); g.rect(axis, 0, W - axis, H - foot); g.clip();
      if (!sr.line) { g.globalAlpha = color.light ? .14 : .16; g.fillStyle = c; g.fill(area); g.globalAlpha = 1; }
      g.strokeStyle = c; g.lineWidth = this.o.plain ? 3 : this.o.axis ? 2 : 1.75; g.lineJoin = g.lineCap = 'round'; g.stroke(line); g.restore();
    }

    if (this.hover != null && n > 1) {
      const t = from + (this.hover - axis) / (W - axis) * span; let i = i0;
      while (i < n - 1 && times[i] < t) i++;
      if (t >= from && times[i] >= from) {
        const x = X(times[i]); g.strokeStyle = color.ink3; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H - foot); g.stroke();
        this.tip.replaceChildren(h('time', { text: new Date(times[i]).toLocaleTimeString([], { hour12: false }) }),
          ...this.series.filter(q => history.series[q.key]?.[i] != null).map(q => h('span', { style: `--k:${color[q.color] ?? q.color}` }, tr(q.label) + ' ', h('b', { text: f(history.series[q.key][i]) }))));
        this.tip.hidden = false; const w = this.tip.offsetWidth;
        this.tip.style.left = (x + w + 14 > W ? x - w - 10 : x + 10) + 'px';
      } else this.tip.hidden = true;
    }
  }
}
