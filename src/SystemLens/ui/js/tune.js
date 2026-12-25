// The song on the main screen, under the motherboard: cover, title, buttons, how far it is and a small meter. It comes with the music and
// stays for a while when that is paused; a click opens the music page.
import { h, raw, css } from './util.js';
import { smallMeter } from './vu.js';
import { better, controls } from './song.js';

export function tunePanel(ctx) {
  const art = h('span', { class: 'art' }), title = h('b'), by = h('span', { class: 'by' }), done = h('i'), gone = h('span', { class: 'gone' }, done), mini = h('span'), grade = h('span', { class: 'grade' }), keys = controls(ctx);
  const el = h('div', { class: 'tune', id: 'sec-vu', hidden: true, onclick: ctx.open }, h('button', { class: 'open', 'aria-label': 'Open the music page' }), art, h('div', { class: 'what' }, title, by, keys.el), h('div', { class: 'far' }, gone, grade), mini);
  let unit, kind, shown, then = 0, sum = null;
  function dress(src) {
    art.replaceChildren(); if (!src) return;
    const img = h('img', { alt: '', draggable: 'false', src }); img.onload = () => { const cut = better(img); if (cut) img.src = cut; }; img.onerror = () => img.remove(); art.append(img);
  }
  return { el, get on() { return !el.hidden; },
    /** `still`: without the meter, when nothing is heard or while a game runs. */
    show(player, song, still) {
      el.hidden = !player && !song; if (el.hidden) { dress(shown = null); return; }
      raw(title, song?.title || player); raw(by, song?.artist ?? ''); if ((song?.cover ?? null) !== shown) dress(shown = song?.cover ?? null); art.hidden = !shown;
      const at = song ? song.position + (song.playing ? performance.now() - song.since : 0) : 0; gone.parentElement.hidden = !song?.duration; keys.el.hidden = !song; keys.show(song); raw(grade, song?.quality ?? ''); if (song?.duration) css(done, 'transform', `scaleX(${Math.min(1, at / song.duration).toFixed(4)})`);
      const k = ctx.vu() === 'digital' ? 'digital' : 'needles', look = k + ctx.tube(); if (look !== kind) { kind = look; mini.className = 'mini ' + k; unit = smallMeter(k, ctx.tube()); mini.replaceChildren(...unit.parts); } mini.hidden = still;
    },
    /** So small a meter needs no more than thirty pictures a second; the loudest of what came in between is shown. */
    hear(x) {
      sum = sum ? { l: Math.max(sum.l, x.l), r: Math.max(sum.r, x.r), p: Math.max(sum.p, x.p), bands: x.bands?.map((v, i) => Math.max(v, sum.bands?.[i] ?? v)) } : x;
      const now = performance.now(); if (now - then < 29) return; unit?.move(sum, Math.min(.1, then ? (now - then) / 1000 : .016), now); then = now; sum = null;
    } };
}
