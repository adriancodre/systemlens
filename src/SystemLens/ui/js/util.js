import * as ro from './lang-ro.js';
export const prefs = { fahrenheit: false, bits: false, lang: 'en', names: {} };
/** Many boards have no names for their fan connectors, so the user can give them one. */
export const named = n => prefs.names?.[n] || n;
/** A numbered sensor says nothing about what it measures. */
export const nameless = n => /^(temperature|temp|sensor|thermal zone)\s*#?\s*\w{0,5}$/i.test(named(n));

// The interface is written in English. Another language is one file with a word list and a few patterns.
const LANGS = { ro };
export function tr(text) {
  const l = LANGS[prefs.lang]; if (!l || typeof text !== 'string') return text;
  if (l.words[text] != null) return l.words[text];
  for (const [re, to] of l.patterns) if (re.test(text)) return text.replace(re, to);
  return text;
}

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag); put(el, attrs, kids); return el;
}
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag); put(el, attrs, kids); return el;
}
function put(el, attrs, kids) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = tr(v);
    else el.setAttribute(k, v === true ? '' : k === 'title' || k === 'aria-label' || k === 'placeholder' ? tr(v) : v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false).map(tr));
}
export const set = (el, text) => { if (el && el.__t !== text) { el.__t = text; el.textContent = tr(text); } };
/** Text that comes from the computer, such as program names, is never translated. */
export const raw = (el, text) => { if (el.__t !== text) { el.__t = text; el.textContent = text; } };
export const attr = (el, k, v) => { v = String(v); if (el && el['__' + k] !== v) { el['__' + k] = v; el.setAttribute(k, v); } };
export const css = (el, k, v) => { v = String(v); if (el && el['__c' + k] !== v) { el['__c' + k] = v; el.style.setProperty(k, v); } };
export const show = (el, on) => { if (el && el.hidden === !!on) el.hidden = !on; };

const has = v => v != null && Number.isFinite(v);
export const num = (v, d = 0) => has(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–';
export const pct = v => has(v) ? Math.round(v) + '%' : '–';
export const temp = v => has(v) ? Math.round(prefs.fahrenheit ? v * 1.8 + 32 : v) + '°' : '–';
export const watt = v => has(v) ? (v < 10 ? v.toFixed(1) : Math.round(v)) + ' W' : '–';
export const ghz = v => has(v) ? (v >= 1000 ? (v / 1000).toFixed(2) + ' GHz' : Math.round(v) + ' MHz') : '–';
export const volt = v => has(v) ? v.toFixed(v < 2 ? 3 : 2) + ' V' : '–';
export function bytes(v, d) {
  if (!has(v)) return '–';
  const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']; let i = 0;
  while (v >= 1000 && i < 5) { v /= 1024; i++; }
  return v.toFixed(d ?? (i < 2 || v >= 100 ? 0 : 1)) + ' ' + u[i];
}
// Drive makers count in thousands, so capacities match what is printed on the label.
export function capacity(v) { return !has(v) ? '–' : v >= 9.95e11 ? +(v / 1e12).toFixed(1) + ' TB' : Math.round(v / 1e9) + ' GB'; }
export const rate = v => bytes(v) + '/s';
export function netRate(v) {
  if (!prefs.bits) return rate(v);
  if (!has(v)) return '–';
  v *= 8; const u = ['b', 'Kb', 'Mb', 'Gb']; let i = 0;
  while (v >= 1000 && i < 3) { v /= 1000; i++; }
  return v.toFixed(i < 1 || v >= 100 ? 0 : 1) + ' ' + u[i] + '/s';
}
export const link = v => !v ? '–' : v >= 1e9 ? +(v / 1e9).toFixed(1) + ' Gb/s' : Math.round(v / 1e6) + ' Mb/s';
export function duration(sec) {
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
export const split = text => { const i = text.lastIndexOf(' '); return i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i + 1)]; };

/** good | warn | crit for a temperature, by kind of part */
const LIMITS = { cpu: [85, 95], gpu: [84, 92], hot: [98, 108], vram: [96, 104], nvme: [70, 80], ssd: [60, 70], hdd: [50, 58], board: [70, 85], vrm: [90, 105], dimm: [65, 80] };
export const level = (kind, v) => !has(v) ? '' : v >= LIMITS[kind][1] ? 'crit' : v >= LIMITS[kind][0] ? 'warn' : '';
export const boardKind = name => /vrm|mos|voltage/i.test(name) ? 'vrm' : 'board';
