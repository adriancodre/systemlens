import { h, attr } from './util.js';
import { PALETTES, resolvePalette, mix } from './palettes.js';
import { SECTIONS } from './sections.js';

const GROUP = (title, ...kids) => h('section', {}, h('h3', { text: title }), kids);
function toggle(label, on, change, note) { const b = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(on), onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; attr(b, 'aria-checked', v); change(v); } }, h('span', {}, label, note ? h('small', { text: note }) : null), h('i')); return b; }
function choice(label, options, value, change) { const set = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, options.map(([v, t]) => h('button', { role: 'radio', 'aria-checked': String(v === value), text: t, onclick: e => { for (const b of set.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); change(v); } }))); return h('div', { class: 'field' }, h('span', { text: label }), set); }

export function buildSettings(root, state, act) {
  const u = state.settings, w = state.window ?? {}, x = state.snap, m = state.machine;
  const swatch = (id, p) => h('button', { class: 'swatch', role: 'radio', 'aria-checked': String(u.palette === id), style: `background:${p.plate};color:${p.ink}`, onclick: () => { act.ui({ palette: id }); act.redraw(); } }, h('span', { class: 'chips' }, p.c.map(c => h('i', { style: `background:${c}` }))), p.name);
  const own = resolvePalette({ palette: 'custom', custom: u.custom });
  const pick = (label, value, change) => h('label', { class: 'pick' }, h('input', { type: 'color', value, oninput: e => change(e.target.value) }), label);
  const custom = u.palette === 'custom' ? h('div', { class: 'picks' }, pick('Panels', own.plate, v => act.ui({ custom: { ...u.custom, plate: v } })), ['Processor', 'Memory', 'Graphics', 'Storage'].map((n, i) => pick(n, own.c[i], v => { const c = [...resolvePalette({ palette: 'custom', custom: u.custom }).c]; c[i] = v; act.ui({ custom: { ...u.custom, c } }); }))) : null;

  root.replaceChildren(h('header', {}, h('h2', { text: 'Settings' }), h('button', { class: 'btn', text: 'Close settings', onclick: act.close })), h('div', { class: 'scroll' },
    GROUP('Sections', SECTIONS.filter(d => d.id !== 'battery' || x.battery).map(d => { const missing = d.available && !d.available(x, m); return toggle(d.title, !u.hidden.includes(d.id), on => act.ui({ hidden: on ? u.hidden.filter(q => q !== d.id) : [...u.hidden, d.id] }, true), missing ? 'Nothing to show on this computer' : null); })),
    GROUP('Colors', h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Palette' }, Object.entries(PALETTES).map(([id, p]) => swatch(id, p)), swatch('custom', own)), custom),
    GROUP('Readings', choice('Language', [['en', 'English'], ['ro', 'Română']], u.lang, v => act.language(v)), choice('Temperature', [[false, '°C'], [true, '°F']], u.fahrenheit, v => act.ui({ fahrenheit: v })), choice('Network speed', [[false, 'MB/s'], [true, 'Mb/s']], u.bits, v => act.ui({ bits: v })), choice('Chart history', [[60, '1 min'], [300, '5 min'], [900, '15 min'], [3600, '1 h']], u.window, v => act.ui({ window: v })), choice('Update every', [[500, '0.5 s'], [1000, '1 s'], [2000, '2 s'], [5000, '5 s']], w.interval, v => act.host('interval', v))),
    GROUP('Window', w.displays?.length > 1 ? choice('Show on', w.displays.map(d => [d.id, `${d.name || 'Display'} ${d.width}×${d.height}`]), w.display, v => act.host('display', v)) : null, toggle('Full screen', !!w.fullscreen, () => act.host('fullscreen')), toggle('Keep running when closed', !!w.closeToTray, v => act.host('closeToTray', v), 'The icon next to the clock brings it back')),
    GROUP('Startup and access', toggle('Start with Windows', !!w.autostart, v => act.host('autostart', v), w.installed ? 'With full sensor access, after one administrator prompt' : 'The portable copy starts without administrator sensors. Install SystemLens to have them at sign-in'),
      w.elevated ? h('p', { class: 'hint', text: 'Full sensor access is on.' }) : [toggle('Ask for full sensor access when opened', !!w.askForElevation, v => act.host('askForElevation', v)), h('button', { class: 'btn', text: 'Restart with full sensors', onclick: () => act.host('elevate') })],
      w.sensorDriver === false ? h('p', { class: 'hint' }, 'Processor temperature, fans and voltages also need the free PawnIO driver. ', h('button', { class: 'lnk', text: 'Open the PawnIO website', onclick: () => act.host('link', 'pawnio') })) : null),
    h('p', { class: 'hint' }, `SystemLens ${w.version ?? ''} `, h('button', { class: 'lnk', text: 'Source code on GitHub', onclick: () => act.host('link', 'github') }))));
}
