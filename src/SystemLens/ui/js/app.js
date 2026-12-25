import { applyPalette, resolvePalette } from './palettes.js';
import { h, s, set, attr, prefs, temp, duration, level, boardKind } from './util.js';
import { pushHistory, loadHistory, redrawAll, view, history } from './chart.js';
import { SECTIONS } from './sections.js';
import { arrange } from './layout.js';
import { aperture } from './drawings.js';
import { DETAILS } from './details.js';
import { buildSettings } from './settings.js';
import { createLoader } from './loader.js';

const host = window.chrome?.webview, grid = document.getElementById('grid'), bar = document.getElementById('bar'), layer = document.getElementById('layer'), drawer = document.getElementById('drawer'), q = new URLSearchParams(location.search);
export const state = { settings: { palette: q.get('palette') ?? 'titanium', lang: q.get('lang') ?? 'en', hidden: [], window: 300, fahrenheit: false, bits: false, names: {} }, machine: null, snap: null, window: null };
const live = new Map(), ctx = { send, rename(id, name) { const names = { ...state.settings.names }; if (name && name !== id) names[id] = name; else delete names[id]; actions.ui({ names }, true); } };
export function send(cmd, value) { host?.postMessage({ cmd, value }); }

const icon = d => { const v = s('svg', { viewBox: '0 0 18 18', 'aria-hidden': 'true' }); v.append(s('path', { d })); return v; };
const ICONS = { sensors: 'M3 4h12M3 9h12M3 14h7', settings: 'M2 5h7M13 5h3M11 3v4M2 13h3M9 13h7M7 11v4', windowed: 'M3 6h9v9H3zM6 6V3h9v9h-3', minimize: 'M4 13h10', close: 'M4 4l10 10M14 4L4 14' };
let topRefs;
function buildBar() {
  const m = state.machine, up = h('b'), st = h('div', { class: 'state', role: 'status' }), clock = h('time');
  const btn = (id, label, fn) => h('button', { class: 'icon ' + id, title: label, 'aria-label': label, onclick: fn }, icon(ICONS[id]));
  bar.replaceChildren(h('div', { class: 'mark' }, aperture(24), 'SystemLens'), h('div', { class: 'fact' }, h('b', { text: m.host })), h('div', { class: 'fact', text: `${m.os} ${m.osBuild}` }), h('div', { class: 'fact' }, 'Up ', up), st, clock,
    h('nav', {}, btn('sensors', 'All sensors', () => open === 'sensors' ? closeDetail() : openDetail('sensors')), btn('settings', 'Settings', toggleSettings), btn('windowed', 'Leave full screen (F11)', () => send('fullscreen')), btn('minimize', 'Minimize (Ctrl+M)', () => send('minimize')), btn('close', 'Close', () => send('close'))));
  topRefs = { up, st, clock };
}
export function health(x) {
  const all = []; const add = (kind, name, v) => { const l = level(kind, v); if (l) all.push([l, `${name} at ${temp(v)}`]); };
  add('cpu', 'Processor', x.cpu.temp); x.gpus.forEach(g => { add('gpu', 'Graphics', g.temp); add('hot', 'Graphics hot spot', g.hotSpot); add('vram', 'Video memory', g.memTemp); });
  x.disks.forEach(d => { add(d.kind in { nvme: 1, hdd: 1 } ? d.kind : 'ssd', d.name, d.temp); if (d.health && !/healthy|unknown/i.test(d.health)) all.push(['crit', `${d.name} reports ${d.health.toLowerCase()}`]); d.volumes.forEach(v => { if (v.size && v.free / v.size < .04) all.push(['warn', `${v.letter} is almost full`]); }); });
  x.board.temps.forEach(t => add(boardKind(t.name), t.name, t.value)); if (x.memory.used / x.memory.total > .93) all.push(['warn', 'Memory is almost full']);
  const seen = new Set();   // a volume can span two drives
  return all.filter(a => !seen.has(a[1]) && seen.add(a[1])).sort((a, b) => (a[0] === 'crit' ? 0 : 1) - (b[0] === 'crit' ? 0 : 1));
}

export function rebuild(animate = true) {
  const run = () => {
    const x = state.snap, m = state.machine, visible = SECTIONS.filter(d => !state.settings.hidden.includes(d.id) && (!d.available || d.available(x, m))).map(d => ({ ...d, weight: typeof d.weight === 'function' ? d.weight(x) : d.weight }));
    const cols = arrange(visible, grid.clientWidth, innerHeight); live.clear();
    grid.replaceChildren(...cols.map(list => h('div', { class: 'col' + (cols.length > 2 && list.some(d => d.id === 'board') ? ' wide' : '') }, list.map(d => {
      const p = h('p'), el = h('section', { class: 'sec' + (d.bare ? ' bare' : ''), id: 'sec-' + d.id, tabindex: 0, 'aria-label': d.title, style: `flex-grow:${d.weight};view-transition-name:sec-${d.id}` }, h('header', {}, h('h2', { text: d.title }), p));
      el.addEventListener('click', () => openDetail(d.id)); el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === el) openDetail(d.id); });
      live.set(d.id, { d, el, p, update: d.build(el, m, ctx, x) }); return el;
    }))));
    if (!visible.length) grid.replaceChildren(h('div', { class: 'note' }, h('p', { text: 'Every section is hidden.' }), h('button', { class: 'btn', text: 'Choose sections', onclick: () => { if (drawer.hidden) toggleSettings(); } })));
    state.shape = shape(x); refresh();
  };
  if (animate) change(run); else run();
}
const shape = x => SECTIONS.map(d => (d.available ? +!!d.available(x, state.machine) : 1) + (d.shape?.(x) ?? '')).join('|');
function refresh() { const x = state.snap; for (const { d, p, update } of live.values()) { set(p, d.sub?.(state.machine, x) ?? ''); update(x); } detail?.(x); redrawAll(); refreshBar(x); }
function refreshBar(x) { set(topRefs.up, duration(x.activity.uptimeSeconds)); const bad = health(x); set(topRefs.st, bad.length ? bad[0][1] + (bad.length > 1 ? ` and ${bad.length - 1} more` : '') : 'Everything within limits'); attr(topRefs.st, 'data-level', bad[0]?.[0] ?? ''); set(topRefs.clock, new Date(x.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })); }
export function tick(x) { state.snap = x; pushHistory(x.time, x.series); if (shape(x) !== state.shape) rebuild(); else refresh(); }
export function applySettings() { Object.assign(prefs, { fahrenheit: state.settings.fahrenheit, bits: state.settings.bits, lang: state.settings.lang, names: state.settings.names }); document.documentElement.lang = prefs.lang; view.window = state.settings.window; applyPalette(state.settings); }


// --- opening a section -------------------------------------------------------------------------------------------
// Opening: every other section fades away, then the chosen one grows. Closing is the same in reverse. See data-zoom in style.css.
let open = null, detail = null, from = null, zooms = 0;
const root = document.documentElement, mark = el => { grid.querySelector('.from')?.classList.remove('from'); el?.classList.add('from'); };
function zoom(way, id, fn) {
  const turn = ++zooms, end = () => { if (turn === zooms) { mark(null); delete root.dataset.zoom; } };
  root.dataset.zoom = way; mark(way === 'in' ? document.getElementById('sec-' + id) : null);
  const t = change(() => { fn(); mark(way === 'out' ? document.getElementById('sec-' + id) : null); });
  t ? t.finished.then(end, end) : end();
}
function change(fn) {
  if (!document.startViewTransition || document.hidden) { fn(); return null; }
  const t = document.startViewTransition(fn);   // the browser may skip the animation, for example mid-resize; the update itself still runs
  t.ready.catch(() => {}); t.finished.catch(() => {}); return t;
}
function openDetail(id) {
  if (open === id || !state.snap || !DETAILS[id]) return;
  const x = state.snap, d = SECTIONS.find(q => q.id === id); if (d?.available && !d.available(x, state.machine)) return;
  from = document.getElementById('sec-' + id) ?? document.activeElement;
  zoom('in', id, () => {
    if (open) leave();
    const body = h('div', { class: 'body d-' + id }), title = d?.title ?? 'All sensors', back = h('button', { class: 'icon', title: 'Back to the dashboard (Esc)', 'aria-label': 'Back to the dashboard', onclick: closeDetail }, icon(ICONS.close));
    const el = h('section', { class: 'detail', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', {}, h('h2', { text: title }), h('p', { text: d?.sub?.(state.machine, x) ?? 'Everything the hardware reports, with the lowest and highest value since launch' }), back), body);
    layer.replaceChildren(el); grid.inert = true; grid.classList.add('away'); open = id; detail = DETAILS[id](body, state.machine, x, ctx); detail(x); redrawAll(); back.focus({ focusVisible: false });
  });
}
function leave() { if (open === 'sensors') send('sensors', false); layer.replaceChildren(); grid.inert = false; grid.classList.remove('away'); open = detail = null; }
function closeDetail() { if (!open) return; const id = open, back = from; zoom('out', id, () => { leave(); redrawAll(); (document.getElementById('sec-' + id) ?? back)?.focus?.({ focusVisible: false }); }); }

// --- settings ----------------------------------------------------------------------------------------------------
const actions = {
  ui(patch, layout) { Object.assign(state.settings, patch); applySettings(); send('ui', { ...state.settings, background: resolvePalette(state.settings).carbon }); layout ? rebuild() : refresh(); },
  host: send, redraw: () => drawSettings(), language(lang) { actions.ui({ lang }); buildBar(); rebuild(false); drawSettings(); if (open) { const id = open; leave(); openDetail(id); } }, close: () => toggleSettings(),
};
function drawSettings() { const top = drawer.querySelector('.scroll')?.scrollTop ?? 0; buildSettings(drawer, state, actions); drawer.querySelector('.scroll').scrollTop = top; }
function toggleSettings() { if (!state.snap) return; change(() => { const on = drawer.hidden; drawer.hidden = !on; if (on) drawSettings(); else drawer.replaceChildren(); redrawAll(); }); }
function toast(text) { const t = h('div', { class: 'toast', role: 'status', text }); document.body.append(t); setTimeout(() => t.remove(), 6000); }

addEventListener('keydown', e => {
  if (e.key === 'Escape') open ? closeDetail() : drawer.hidden || toggleSettings();
  else if (e.key === 'F11') send('fullscreen'); else if (e.ctrlKey && e.key.toLowerCase() === 'm') send('minimize'); else if (e.ctrlKey && e.key === ',') toggleSettings(); else return;
  e.preventDefault();
});
let columns = 0; new ResizeObserver(() => { const w = grid.clientWidth, k = w < 760 ? 1 : w < 1240 ? 2 : w > 2700 ? 4 : 3; if (k !== columns && state.snap) { const first = !columns; columns = k; if (!first) rebuild(false); } }).observe(grid);

// --- start -------------------------------------------------------------------------------------------------------
let loader;
function ready(machine, past, first) {
  state.machine = machine; if (past?.times.length) loadHistory(past);
  if (first) state.snap = first; buildBar();
}
if (host) {
  let started = false, prepared = false;
  host.addEventListener('message', ({ data }) => {
    switch (data.type) {
      case 'settings': Object.assign(state.settings, data.ui); applySettings(); loader = createLoader(document.body); document.body.classList.add('on'); break;
      case 'step': loader?.step(data.step, data.found); break;
      case 'ready': ready(data.machine, data.history); prepared = true; break;
      case 'history': if (data.history.times.length) loadHistory(data.history); redrawAll(); break;
      case 'window': state.window = data; if (!drawer.hidden) drawSettings(); document.body.classList.toggle('framed', !data.fullscreen); break;
      case 'toast': toast(data.text); break;
      case 'tick': if (!prepared) break; if (started) tick(data.data); else { started = true; state.snap = data.data; if (history.times.at(-1) !== data.data.time) pushHistory(data.data.time, data.data.series); rebuild(false); loader?.finish(); } break;
    }
  });
  send('hello');
} else demo();

async function demo() {
  const { machine, sample } = await import('./demo.js'), kind = q.get('demo') ?? 'desktop'; applySettings(); await document.fonts.load('16px Saira'); document.body.classList.add('on');
  if (q.get('hide')) state.settings.hidden = q.get('hide').split(',');
  state.window = { interval: 1000, fullscreen: true, displays: machine(kind).displays, display: 'b', elevated: machine(kind).elevated, sensorDriver: machine(kind).sensorDriver, version: 'demo' };
  if (!q.has('still')) state.settings.window = 300;
  const now = Date.now(); let x; for (let i = 900; i > 0; i--) { x = sample(kind, now - i * 1000); pushHistory(x.time, x.series); }
  if (kind === 'desktop') x.sensors = Object.entries(x.series).map(([name, value]) => ({ hardware: name.length > 4 ? 'Nuvoton NCT6799D' : 'AMD Ryzen 5 9600X', type: 'Load', name, value, min: value * .8, max: value * 1.2 }));
  if (q.has('loader')) { loader = createLoader(document.body); const m = machine(kind); for (const [a, b] of [['Windows', m.os], ['Counters', '-'], ['Sensors', '-'], ['Processor', m.cpuName], ['Graphics', x.gpus[0].name], ['Memory', '-'], ['Motherboard', m.boardModel]]) { loader.step(a, b); if (!q.has('still')) await new Promise(r => setTimeout(r, 260)); } if (q.get('loader') === 'hold') return; }
  ready(machine(kind), null, x); rebuild(false); loader?.finish();
  if (q.get('open')) openDetail(q.get('open')); if (q.has('settings')) toggleSettings();
  if (!q.has('still')) setInterval(() => tick(sample(kind, Date.now())), 1000);
}
