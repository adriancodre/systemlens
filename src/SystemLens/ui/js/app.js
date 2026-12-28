import { applyPalette, resolvePalette } from './palettes.js';
import { h, s, tr, set, attr, css, prefs, temp, duration, level, boardKind } from './util.js';
import { pushHistory, pushCores, loadHistory, redrawAll, view, history } from './chart.js';
import { SECTIONS } from './sections.js';
import { arrange } from './layout.js';
import { aperture } from './drawings.js';
import { DETAILS } from './details.js';
import { buildSettings, slide } from './settings.js';
import { createLoader } from './loader.js';
import { PACE, settle } from './pace.js';
import { gamePage } from './game.js';
import { vuPage } from './vu.js';
import { tunePanel } from './tune.js';
import { coverOf } from './song.js';
import { GLANCE, QUIET, placeGlance } from './glance.js';

const host = window.chrome?.webview, grid = document.getElementById('grid'), bar = document.getElementById('bar'), layer = document.getElementById('layer'), drawer = document.getElementById('drawer'), q = new URLSearchParams(location.search);
export const state = { settings: { palette: q.get('palette') ?? 'titanium', lang: q.get('lang') ?? 'en', view: q.get('view') ?? 'detailed', pattern: q.get('bg') ?? 'traces', beside: q.get('beside') ?? 'parts', pace: 'medium', hidden: [], hiddenGlance: QUIET, window: 300, fahrenheit: false, bits: false, names: {} }, machine: null, snap: null, window: null };
let pictures = null, volume = null, player = null, song = null, tune = null; const live = new Map(), ctx = { send, open: id => openDetail(id), close: () => closeDetail(), turn: fn => zoom('turn', 'vu', fn), ui: patch => actions.ui(patch), vu: () => state.settings.vu, tube: () => state.settings.tube, listen: () => listen(), player: () => player, song: () => song, volume: () => volume,
  at: () => song ? Math.min(song.duration || Infinity, song.position + (song.playing ? performance.now() - song.since : 0)) : 0,
  scrub(ms) { if (!song?.duration) return; song.position = Math.min(song.duration - 1000, Math.max(0, ms)); song.since = performance.now(); if (open === 'vu') detail.moved(); else showTune(); },   // only shows it
  seek(ms) { ctx.scrub(ms); if (song) send('seek', Math.round(song.position)); },
  lyrics: () => state.settings.lyrics, art: game => pictures?.key === game?.key ? pictures : null, rename(id, name) { const names = { ...state.settings.names }; if (name && name !== id) names[id] = name; else delete names[id]; actions.ui({ names }, true); } };
export function send(cmd, value) { host?.postMessage({ cmd, value }); }

const icon = d => { const v = s('svg', { viewBox: '0 0 18 18', 'aria-hidden': 'true' }); v.append(s('path', { d })); return v; };
const ICONS = { vu: 'M2 13.5a7 7 0 0 1 14 0M9 13.5l3.2-5.5M7.5 13.5h3', sensors: 'M3 4h12M3 9h12M3 14h7', settings: 'M2 5h7M13 5h3M11 3v4M2 13h3M9 13h7M7 11v4', windowed: 'M3 6h9v9H3zM6 6V3h9v9h-3', minimize: 'M4 13h10', close: 'M4 4l10 10M14 4L4 14' };
let topRefs, light = null;
function showLight() {
  if (!topRefs) return; const el = topRefs.sun, auto = state.window?.lightAuto !== false, v = light?.value; topRefs.light.hidden = v == null; if (v == null) return;
  const label = `${tr('Monitor brightness')} ${v}%, ${tr('Auto')} ${tr(auto ? 'on' : 'off')}`; attr(el, 'aria-label', label); attr(el, 'aria-pressed', String(auto)); set(topRefs.lit, v + '%'); css(el.firstChild, '--lit', v); attr(topRefs.lit, 'aria-label', label);
  document.body.classList.toggle('dimmed', light.dimmed != null); css(document.body, '--dim', 1 - (light.dimmed ?? 100) / 100);
  for (const r of document.querySelectorAll('#brightness, #lamp')) if (+r.value !== v && Date.now() - moved > 1500) { r.value = v; css(r, '--at', v + '%'); r.closest('.slide').querySelector('b').textContent = v + '%'; }
}
let moved = 0, lampOff;
/** The slider under the percentage; it goes away when it is not used for a while. */
function toggleLamp(show = topRefs.lamp.hidden) {
  const el = topRefs.lamp; clearTimeout(lampOff); el.hidden = !show; attr(topRefs.lit, 'aria-expanded', String(show)); if (!show) return;
  const stay = () => { clearTimeout(lampOff); lampOff = setTimeout(() => toggleLamp(false), 6000); };
  el.replaceChildren(slide('lamp', 'Monitor brightness', light.value, 100, v => v + '%', v => { moved = Date.now(); state.window.brightness = v; send('brightness', v); stay(); })); stay(); el.querySelector('input').focus({ focusVisible: false });
}
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') send('touched'); if (topRefs && !topRefs.lamp.hidden && !topRefs.light.contains(e.target)) toggleLamp(false); }, true);
function toggleAuto() { const w = state.window; w.lightAuto = w.lightAuto === false; send('lightAuto', w.lightAuto); showLight(); }
function buildBar() {
  const m = state.machine, iris = aperture(24), up = h('b'), st = h('div', { class: 'state', role: 'status' }), clock = h('time'), lit = h('button', { class: 'lit', 'aria-label': 'Monitor brightness', 'aria-expanded': 'false', onclick: () => toggleLamp() }), lamp = h('div', { class: 'lamp', hidden: true, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); toggleLamp(false); lit.focus(); } } }), sun = h('button', { class: 'sun', onclick: toggleAuto }, s('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true' }, s('circle', { class: 'track', cx: 20, cy: 20, r: 18 }), s('circle', { class: 'arc', cx: 20, cy: 20, r: 18, pathLength: 100 }), s('circle', { class: 'disc', cx: 20, cy: 20, r: 4.2 }), s('path', { class: 'auto', d: 'M15.6 26L20 14.4 24.4 26M17.2 22h5.6' }), s('path', { class: 'rays', d: 'M20 9.5v3M20 27.5v3M9.5 20h3M27.5 20h3M12.6 12.6l2.1 2.1M25.3 25.3l2.1 2.1M27.4 12.6l-2.1 2.1M14.7 25.3l-2.1 2.1' }))), light = h('div', { class: 'light', hidden: true }, sun, lit, lamp), news = h('button', { class: 'news', onclick: () => send('link', 'update') });
  const btn = (id, label, fn) => h('button', { class: 'icon ' + id, 'aria-label': label, onclick: fn }, icon(ICONS[id]));
  bar.replaceChildren(h('div', { class: 'mark' }, iris, h('span', { text: 'SystemLens' })), h('div', { class: 'fact' }, h('b', { text: m.host })), h('div', { class: 'fact', text: `${m.os} ${m.osBuild}` }), h('div', { class: 'fact' }, 'Up ', up), news, st, light, clock,
    h('nav', {}, btn('vu', 'Sound meters', () => open === 'vu' ? closeDetail() : openDetail('vu')), btn('sensors', 'All sensors', () => open === 'sensors' ? closeDetail() : openDetail('sensors')), btn('settings', 'Settings', toggleSettings), btn('windowed', 'Leave full screen (F11)', () => send('fullscreen')), btn('minimize', 'Minimize (Ctrl+M)', () => send('minimize')), btn('close', 'Close', () => send('close'))));
  topRefs = { up, st, clock, news, iris, light, lit, sun, lamp }; showNews(); showLight(); tune = tunePanel({ ...ctx, open: () => { openDetail('vu'); byMusic = true; } });
}
function showNews() { const v = state.window?.newer; if (!topRefs) return; topRefs.news.hidden = !v; set(topRefs.news, v ? `Version ${v} is available` : ''); }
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
    const x = state.snap, m = state.machine, glance = state.settings.view !== 'full', visible = SECTIONS.filter(d => !state.settings[glance ? 'hiddenGlance' : 'hidden'].includes(d.id) && (!d.available || d.available(x, m))).map(d => ({ ...d, weight: typeof d.weight === 'function' ? d.weight(x) : d.weight }));
    live.clear(); document.body.classList.toggle('glance', glance); document.body.classList.toggle('near-right', (q.get('side') ?? (screen.availLeft < 0 ? 'right' : '')) === 'right');
    const make = d => {
      const p = h('p'), el = h('section', { class: 'sec' + (d.bare ? ' bare' : ''), id: 'sec-' + d.id, tabindex: 0, 'aria-label': d.title, style: `flex-grow:${d.weight};view-transition-name:sec-${d.id}` }, h('header', {}, h('h2', { text: d.title }), p));
      el.addEventListener('click', () => openDetail(d.id)); el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === el) openDetail(d.id); });
      live.set(d.id, { d, el, p, update: (glance ? GLANCE[d.id] : d.build)(el, m, ctx, x) }); return el;
    };
    if (glance) placeGlance(grid, visible.map(d => ({ id: d.id, el: make(d) })), x, tune.el);
    else { const cols = arrange(visible, grid.clientWidth, innerHeight); grid.replaceChildren(...cols.map(list => h('div', { class: 'col' + (cols.length > 2 && list.some(d => d.id === 'board') ? ' wide' : '') }, list.map(make)))); }
    if (!visible.length) grid.replaceChildren(h('div', { class: 'note' }, h('p', { text: 'Every section is hidden.' }), h('button', { class: 'btn', text: 'Choose sections', onclick: () => { if (drawer.hidden) toggleSettings(); } })));
    state.shape = shape(x); refresh();
  };
  if (animate) change(run); else run();
}
const shape = x => SECTIONS.map(d => (d.available ? +!!d.available(x, state.machine) : 1) + (d.shape?.(x) ?? '')).join('|');
let recent = [], shownAt = 0, warned = new Set(), latest = null;
/** Brings the sections up to date. Behind an open page they rest, and catch up when it closes. */
function fill() { if (latest) for (const { d, p, update } of live.values()) { set(p, d.sub?.(state.machine, latest) ?? ''); update(latest); } }
const alerts = x => health(x).map(([l, text]) => l + text.replace(/-?\d+°/, ''));
/** Without `calm` everything is redrawn from the newest reading. With it the dashboard waits for its turn, unless something new is wrong. */
function refresh(calm) {
  const x = state.snap, urgent = alerts(x).some(a => !warned.has(a)), due = !calm || urgent || x.time - shownAt >= (PACE[state.settings.pace] ?? PACE.medium) - 250;
  if (due) {
    const y = !calm || urgent ? x : settle(recent); recent = []; shownAt = x.time; warned = new Set(alerts(x));
    latest = y; if (!open) fill();
    refreshBar(x, y); if (open === 'game' || open === 'vu') detail(y);
  }
  showTune(); if (x.game) played = x.time; else if ((open === 'game' || inGame) && x.time - played > 3500) closeDetail();   // back to the dashboard as soon as the game has ended
  if (open !== 'game' && open !== 'vu') detail?.(x); else detail?.live?.(); if (due || open) redrawAll(); /* the charts wait for the figures: every redraw wakes the graphics card */ set(topRefs.clock, new Date(x.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }));
}
function refreshBar(x, y) { set(topRefs.up, duration(x.activity.uptimeSeconds)); const bad = health(x); set(topRefs.st, bad.length ? bad[0][1] + (bad.length > 1 ? ` and ${bad.length - 1} more` : '') : state.settings.view === 'full' ? 'Everything within limits' : 'All good'); attr(topRefs.st, 'data-level', bad[0]?.[0] ?? ''); attr(topRefs.iris, 'data-level', bad[0]?.[0] ?? '');
  topRefs.iris.openTo(.14 + Math.min(1, Math.max(y.cpu.load || 0, ...y.gpus.map(g => g.load || 0)) / 100) * .62);   // the iris opens with the load
}
export function tick(x) { state.snap = x; pushHistory(x.time, x.series); pushCores(x.cpu.threads, state.machine.cpuCores); recent.push(x); if (recent.length > 12) recent.shift(); if (shape(x) !== state.shape) rebuild(); else refresh(true); }
export function applySettings() { Object.assign(prefs, { fahrenheit: state.settings.fahrenheit, bits: state.settings.bits, lang: state.settings.lang, names: state.settings.names }); document.documentElement.lang = prefs.lang; view.window = state.settings.window; document.body.classList.toggle('curves', state.settings.beside === 'curves'); document.body.classList.toggle('minimal', state.settings.view === 'minimal'); applyPalette(state.settings); }


// --- opening a section -------------------------------------------------------------------------------------------
// Opening: every other section fades away, then the chosen one grows. Closing is the same in reverse. See data-zoom in style.css.
let inGame = false;   // a section that was opened from the page of the game closes with it
let open = null, detail = null, from = null, zooms = 0, played = 0;
const place = id => document.getElementById('sec-' + (id === 'game' ? 'gpu' : id));   // the game lives in the graphics section
const root = document.documentElement, mark = el => { grid.querySelector('.from')?.classList.remove('from'); el?.classList.add('from'); };
function zoom(way, id, fn) {
  const turn = ++zooms, end = () => { if (turn === zooms) { mark(null); delete root.dataset.zoom; } };
  if (id === 'vu') way = { in: 'rise', out: 'sink' }[way] ?? way;   // the devices come as a whole, out of the song on the main screen
  if (way === 'rise') { const q = tune?.on && tune.el.getBoundingClientRect(); root.style.setProperty('--from', q?.width ? `${Math.round(q.x + q.width / 2)}px ${Math.round(q.y + q.height / 2)}px` : '50% 50%'); }
  root.dataset.zoom = way; mark(way === 'in' ? place(id) : null);
  const t = change(() => { fn(); mark(way === 'out' ? place(id) : null); if (id === 'vu') return drawn(); });
  t ? t.finished.then(end, end) : end();
}
/** The pictures of the page that is about to appear, so that it comes complete. It does not wait long for them. */
const drawn = () => Promise.race([new Promise(r => setTimeout(r, 250)), Promise.resolve(song?.cover && coverOf(song.cover)).then(() => Promise.all([...layer.querySelectorAll('img')].map(i => i.decode().catch(() => {}))))]);
function change(fn) {
  if (!document.startViewTransition || document.hidden) { fn(); return null; }
  const t = document.startViewTransition(fn);   // the browser may skip the animation, for example mid-resize; the update itself still runs
  t.ready.catch(() => {}); t.finished.catch(() => {}); return t;
}
function openDetail(id) {
  const make = id === 'vu' ? vuPage : id === 'game' ? state.snap?.game && gamePage : DETAILS[id]; if (open === id || !state.snap || !make) return;
  const x = state.snap, d = SECTIONS.find(q => q.id === id); if (d?.available && !d.available(x, state.machine)) return;
  from = place(id) ?? document.activeElement;
  byMusic = false; inGame = id !== 'game' && id !== 'vu' && (open === 'game' || inGame);
  zoom('in', id, () => {
    if (open) leave();
    const body = h('div', { class: 'body d-' + id }), title = id === 'vu' ? 'Sound meters' : id === 'game' ? 'Game' : d?.title ?? 'All sensors', back = h('button', { class: 'icon', 'aria-label': 'Back to the dashboard', onclick: closeDetail }, icon(ICONS.close));
    const el = h('section', { class: 'detail' + (id === 'game' ? ' play' : id === 'vu' ? ' hifi' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', {}, h('h2', { text: title }), h('p', { text: d?.sub?.(state.machine, x) ?? 'Everything the hardware reports, with the lowest and highest value since launch' }), back), body);
    layer.replaceChildren(el); grid.inert = true; grid.classList.add('away'); open = id; document.body.classList.toggle('gaming', id === 'game'); detail = make(body, state.machine, x, ctx); detail(x); listen(); redrawAll(); (body.querySelector('.back') ?? back).focus({ focusVisible: false });
  });
}
function leave() { detail?.stop?.(); if (open === 'sensors') send('sensors', false); layer.replaceChildren(); grid.inert = false; grid.classList.remove('away'); open = detail = null; fill(); document.body.classList.remove('gaming'); listen(); }
/** The meters come with the music and go with it, but never in the way of a game or of something that is being looked at. */
let byMusic = false, listening = '';
/** The sound is measured only while a meter is on the screen. */
function listen() { const on = open === 'vu' || !open && !!player && !!tune?.on && tune.el.isConnected && !state.snap?.game; const what = !on ? '' : state.settings.vu === 'digital' ? 'bands' : 'level'; if (what !== listening) send('vu', listening = what); }
function showTune() { if (!tune) return; const was = tune.on; tune.show(player, song, !player || !!state.snap?.game); if (was !== tune.on) { grid.classList.toggle('tuned', tune.on); redrawAll(); } listen(); }
function music(name) {
  const starts = name && !player && !tune?.on;   // a paused song that goes on is not a reason to open the page
  player = name || null;
  if (starts && state.settings.vuAuto !== false && !open && drawer.hidden && state.snap && !state.snap.game) { openDetail('vu'); byMusic = true; }
  else if (!player && open === 'vu' && byMusic) closeDetail(); else if (open === 'vu') detail(state.snap);
  showTune();
}
function closeDetail() { byMusic = inGame = false; if (!open) return; const id = open, back = from; zoom('out', id, () => { leave(); redrawAll(); const to = place(id) ?? back; (to?.querySelector?.(':scope > .open') ?? to)?.focus?.({ focusVisible: false }); }); }

// --- settings ----------------------------------------------------------------------------------------------------
const actions = {
  ui(patch, layout) { Object.assign(state.settings, patch); applySettings(); send('ui', { ...state.settings, background: resolvePalette(state.settings).carbon }); layout ? rebuild() : refresh(); },
  host: send, moved: () => { moved = Date.now(); }, redraw: () => drawSettings(), language(lang) { actions.ui({ lang }); buildBar(); rebuild(false); drawSettings(); if (open) { const id = open; leave(); openDetail(id); } }, close: () => toggleSettings(),
};
function drawSettings() { const top = drawer.querySelector('.scroll')?.scrollTop ?? 0; buildSettings(drawer, state, actions); drawer.querySelector('.scroll').scrollTop = top; }
function toggleSettings() { if (!state.snap) return; change(() => { const on = drawer.hidden; drawer.hidden = !on; if (on) { drawSettings(); send('readBrightness'); } else drawer.replaceChildren(); redrawAll(); }); }
function toast(text) { const t = h('div', { class: 'toast', role: 'status', text }); document.body.append(t); setTimeout(() => t.remove(), 6000); }

addEventListener('keydown', e => {
  if (e.key === 'Tab') { e.preventDefault(); return; }   // an instrument, not a form: nothing here is walked through
  if (e.key === 'Escape') open ? detail.back?.() || closeDetail() : drawer.hidden || toggleSettings();
  else if (e.key === 'F11') send('fullscreen'); else if (e.ctrlKey && e.key.toLowerCase() === 'm') send('minimize'); else if (e.ctrlKey && e.key === ',') toggleSettings(); else return;
  e.preventDefault();
});
let columns = 0; new ResizeObserver(() => { const w = grid.clientWidth, k = (w < 620 ? 0 : w < 760 ? 1 : w < 1240 ? 2 : w > 2700 ? 4 : 3) + (w < innerHeight * 1.15 ? 't' : ''); if (k !== columns && state.snap) { const first = !columns; columns = k; if (!first) rebuild(false); } }).observe(grid);

// --- start -------------------------------------------------------------------------------------------------------
let loader;
function ready(machine, past, first) {
  state.machine = machine; if (past?.times.length) loadHistory(past);
  if (first) state.snap = first; buildBar();
}
if (host) {
  let started = false, prepared = false, waiting = '';
  host.addEventListener('message', ({ data }) => {
    switch (data.type) {
      case 'settings': Object.assign(state.settings, data.ui); applySettings(); loader = createLoader(document.body); document.body.classList.add('on'); break;
      case 'step': loader?.step(data.step, data.found); break;
      case 'ready': ready(data.machine, data.history); prepared = true; break;
      case 'history': if (data.history.times.length) loadHistory(data.history); redrawAll(); break;
      case 'light': light = data; showLight(); break;
      case 'window': state.window = data; showNews(); showLight(); if (!drawer.hidden) drawSettings(); document.body.classList.toggle('framed', !data.fullscreen); break;
      case 'art': pictures = data; if (state.snap && started) refresh(); break;
      case 'music': if (started) music(data.player); else waiting = data.player; break;
      case 'song': song = data.song ? { ...data.song, cover: data.cover, since: performance.now() } : null; if (open === 'vu') detail.song(song); showTune(); break;
      case 'lyrics': if (open === 'vu') detail.words(data.key, data.sheet); break;
      case 'volume': volume = data.level; if (open === 'vu') detail.volume(volume); break;
      case 'vu': (open === 'vu' ? detail : tune)?.hear(data); break;
      case 'toast': toast(data.text); break;
      case 'tick': if (!prepared) break; if (started) tick(data.data); else { started = true; state.snap = data.data; if (history.times.at(-1) !== data.data.time) pushHistory(data.data.time, data.data.series); rebuild(false); loader?.finish(); if (waiting) music(waiting); } break;
    }
  });
  send('hello');
} else demo();

async function demo() {
  const { machine, sample } = await import('./demo.js'), kind = q.get('demo') ?? 'desktop'; applySettings(); await document.fonts.load('16px Saira'); document.body.classList.add('on');
  if (q.has('hide')) state.settings.hidden = state.settings.hiddenGlance = q.get('hide').split(',');
  light = { value: +(q.get('light') ?? 27), dimmed: q.has('page') ? +q.get('page') : null };
  state.window = { interval: 1000, fullscreen: true, displays: machine(kind).displays, display: 'b', elevated: machine(kind).elevated, sensorDriver: machine(kind).sensorDriver, version: 'demo', players: ['Spotify', 'TIDAL', 'YouTube', 'Apple Music', 'Deezer', 'Amazon Music', 'foobar2000', 'MusicBee', 'AIMP'].map((name, i) => ({ name, on: i !== 3 })), checkForUpdates: true, newer: q.get('newer'), brightness: 40, lightAuto: q.get('auto') !== '0', touch: true, restartTouch: true, gamePictures: true };
  if (!q.has('still')) state.settings.window = 300;
  const now = Date.now(); let x; for (let i = 900; i > 0; i--) { x = sample(kind, now - i * 1000); pushHistory(x.time, x.series); pushCores(x.cpu.threads, machine(kind).cpuCores); }
  if (kind === 'desktop') x.sensors = Object.entries(x.series).map(([name, value]) => ({ hardware: name.length > 4 ? 'Nuvoton NCT6799D' : 'AMD Ryzen 5 9600X', type: 'Load', name, value, min: value * .8, max: value * 1.2 }));
  if (q.has('loader')) { loader = createLoader(document.body); const m = machine(kind); for (const [a, b] of [['Windows', m.os], ['Counters', '-'], ['Sensors', '-'], ['Processor', m.cpuName], ['Graphics', x.gpus[0].name], ['Memory', '-'], ['Motherboard', m.boardModel]]) { loader.step(a, b); if (!q.has('still')) await new Promise(r => setTimeout(r, 260)); } if (q.get('loader') === 'hold') return; }
  if (q.has('art')) { const at = n => q.get('art') && !(q.get('without') ?? '').includes(n) ? `${q.get('art')}/${n}` : null; pictures = { key: 'demo', hero: at('hero.jpg'), cover: at('cover.jpg'), logo: at('logo.png') }; }
  ready(machine(kind), null, x); rebuild(false); loader?.finish();
  if (q.has('song')) { state.settings.lyrics = q.has('lyrics'); song = (await import('./demo.js')).song(q.get('cover')); if (q.get('song')) song.position = +q.get('song') * 1000; }
  if (q.has('vu')) state.settings.vu = q.get('vu'); if (q.has('tube')) state.settings.tube = q.get('tube'); player = q.get('player'); showTune();
  setInterval(() => { if (open && open !== 'vu' || q.has('mute')) return; const t = Date.now() / 1000, beat = Math.exp(-(t * 2 % 1) * 3.2), v = k => Math.min(1, .05 + .5 * beat + .2 * Math.abs(Math.sin(t * 1.7 + k)) * Math.abs(Math.sin(t * 7.3 + k * 3))), l = v(0), r = v(1.1) * .8; (open ? detail : tune).hear({ l, r, p: Math.min(1, l * 1.7), bands: Array.from({ length: 24 }, (_, i) => Math.round(-16 - i * 1.15 - 9 * Math.abs(Math.sin(i * .9 + t * .6)) - (i < 7 ? 14 * (1 - beat) : 9 * Math.abs(Math.sin(t * (2 + i * .37) + i * 2.1))))) }); }, 33);
  if (q.get('open')) openDetail(q.get('open')); if (q.has('lyrics')) setTimeout(async () => detail?.words?.(song.key, (await import('./demo.js')).words), 900); if (q.has('settings')) toggleSettings();
  if (!q.has('still')) setInterval(() => tick(sample(kind, Date.now())), 1000);
}
