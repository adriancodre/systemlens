// What is playing, beside the sound meters: the cover, whose colors the page takes, the title, how far it is, and the lyrics when they are wanted.
import { h, s, tr, set, raw, css, attr } from './util.js';

/** A cover of 150 pixels, as TIDAL hands it over, would look soft: it is enlarged in one go and its edges are drawn a little harder. */
function crisp(img) {
  const n = 480, make = f => { const g = h('canvas', { width: n, height: n }).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.filter = f; g.drawImage(img, 0, 0, n, n); return g; };
  const g = make('none'), a = g.getImageData(0, 0, n, n), b = make('blur(2.6px)').getImageData(0, 0, n, n).data, p = a.data;
  for (let i = 0; i < p.length; i++) if (i % 4 < 3) p[i] += Math.max(-46, Math.min(46, (p[i] - b[i]) * 1.15)); g.putImageData(a, 0, 0); return g.canvas.toDataURL();
}
/** The cover as it should be shown, or nothing when it is fine as it is. */
export const better = img => img.naturalWidth === img.naturalHeight && img.naturalWidth < 240 && img.naturalWidth > 60 ? crisp(img) : bare(img);
/** Spotify hands over its covers with a frame and its name below. Only the cover itself is kept. */
function bare(img) {
  const w = img.naturalWidth; if (w !== 300 || img.naturalHeight !== 300) return null;
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 300; g.drawImage(img, 0, 0);
  const side = x => { const p = g.getImageData(x, 0, 1, 300).data; for (let i = 4; i < p.length; i++) if (Math.abs(p[i] - p[i % 4]) > 6) return false; return true; };
  if (![3, 16, 29, 270, 284, 296].every(side)) return null;
  const cut = document.createElement('canvas'); cut.width = cut.height = 232; cut.getContext('2d').drawImage(img, 34, 1, 232, 232, 0, 0, 232, 232); return cut.toDataURL();
}

let latest = null, ready = null;
/** The cover, loaded and made better once for everything that shows it; nothing when there is none. */
export function coverOf(src) {
  if (!src) return Promise.resolve(null);
  if (src !== latest) { latest = src; ready = new Promise(done => { const img = new Image(); img.onload = () => { const cut = better(img); if (cut) img.src = cut; else done(img); }; img.onerror = () => done(null); img.src = src; }); }
  return ready;
}
/** The cover out of focus, for the background. Blurred once and small, which is less work than a CSS filter over the whole screen. */
function blurred(img) {
  const c = h('canvas', { width: 160, height: 90 }), g = c.getContext('2d'), k = Math.max(192 / img.naturalWidth, 108 / img.naturalHeight), w = img.naturalWidth * k, t = img.naturalHeight * k;
  g.filter = 'blur(8px)'; g.drawImage(img, (160 - w) / 2, (90 - t) / 2, w, t); return c;
}


/** The quality as it is written on metal. */
export const engraved = quality => (quality ?? '').replace('-bit', '-BIT').replace(/(\d)kHz/, '$1 kHz');

/** Makes a line go to the place in the song where it is touched. The player is asked once, when the finger is lifted: each time it stops for an instant. */
export function seeker(el, ctx) {
  let at = null; const place = e => { const q = el.getBoundingClientRect(); ctx.scrub(at = Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)) * ctx.song().duration); };
  attr(el, 'role', 'slider'); attr(el, 'aria-label', tr('Position in the song')); el.addEventListener('click', e => e.stopPropagation());
  el.addEventListener('pointerdown', e => { if (!ctx.song()?.seek || e.button) return; try { el.setPointerCapture(e.pointerId); } catch { /* it has just been lifted */ } place(e); });
  el.addEventListener('pointermove', e => { if (at != null) place(e); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { if (at != null) ctx.seek(at); at = null; });
  el.addEventListener('keydown', e => { const d = { ArrowLeft: -5000, ArrowRight: 5000 }[e.key]; if (d && ctx.song()?.seek) { e.preventDefault(); ctx.seek(ctx.at() + d); } });
  return song => { attr(el, 'data-seek', !!song?.seek); attr(el, 'tabindex', song?.seek ? 0 : -1); };
}

/** Previous, play or pause, next. They press the same buttons as the media keys. Held down, previous and next run through the song, faster and faster. */
export function controls(ctx, dress = '') {
  const icon = d => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d })), key = (cls, label, d, what) => h('button', { class: dress + cls, 'aria-label': label, onclick: e => { e.stopPropagation(); ctx.send('player', what); } }, icon(d));
  const back = key('back1', 'Previous song', 'M6 5v14M19 5.5v13L8.5 12z', 'previous'), play = key('play1', 'Play', '', 'toggle'), next = key('next1', 'Next song', 'M18 5v14M5 5.5v13L15.5 12z', 'next'); let was;
  function hold(button, way) {
    let wait = 0, run = 0, at = 0, held = false; const end = () => { clearTimeout(wait); if (run) { clearInterval(run); run = 0; ctx.seek(at); } };
    button.addEventListener('pointerdown', e => {
      held = false; if (e.button || !ctx.song()?.seek) return; try { button.setPointerCapture(e.pointerId); } catch { /* it has just been lifted */ }
      wait = setTimeout(() => { held = true; at = ctx.at(); let n = 0; run = setInterval(() => { n++; at = Math.min((ctx.song()?.duration ?? 0) - 1000, Math.max(0, at + way * (n < 14 ? 1000 : n < 36 ? 2000 : 5000))); ctx.scrub(at); }, 120); }, 450);
    });
    for (const n of ['pointerup', 'pointercancel']) button.addEventListener(n, end);
    button.addEventListener('click', e => { if (held) { held = false; e.stopImmediatePropagation(); e.stopPropagation(); } }, true); button.addEventListener('contextmenu', e => e.preventDefault());
  }
  hold(back, -1); hold(next, 1);
  const buttons = [back, play, next]; return { buttons, el: dress ? null : h('div', { class: 'keys' }, buttons), show(song) { back.disabled = !song?.back; play.disabled = !song; next.disabled = !song?.ahead; if (!song) song = { playing: false }; if (song.playing === was) return; was = song.playing; attr(play.querySelector('path'), 'd', was ? 'M8 5v14M16 5v14' : 'M7 4.5v15L19.5 12z'); const label = tr(was ? 'Pause' : 'Play'); attr(play, 'aria-label', label); } };
}

export function songPanel(box, tones, ctx, unit, stage) {
  const wash = h('div', { class: 'wash' }), { el: about, cover } = unit;
  const { list, glass: lyrics } = stage;
  const button = h('button', { class: 'btn', text: 'Lyrics', hidden: true, onclick: () => { ctx.ui({ lyrics: !ctx.lyrics() }); ask(); } });
  let song = null, shown, sheet = null, now = -2;   // now: the line being sung, -1 before the first, -2 not placed yet
  const where = () => song ? Math.min(song.duration || Infinity, song.position + (song.playing ? performance.now() - song.since : 0)) : 0;
  const note = text => { sheet = null; stage.note(text); list.style.transform = ''; lyrics.classList.remove('free'); };
  function ask() { const on = !!ctx.lyrics(); attr(button, 'aria-pressed', on); stage.el.hidden = !on || !song; box.classList.toggle('sung', on && !!song); if (on && song) note('Looking for the lyrics on lrclib.net'); ctx.send('lyrics', on); }
  function follow() {
    if (!song) return; const at = where(); unit.tick();
    if (!sheet?.timed || !song.sure) return; let i = -1; while (i + 1 < sheet.lines.length && sheet.lines[i + 1].at <= at + 150) i++;
    if (i === now) return; list.style.transition = now === -2 ? 'none' : ''; now = i; stage.light(i);
  }
  const timer = setInterval(follow, 200), sized = new ResizeObserver(() => { now = -2; follow(); }); sized.observe(lyrics);
  function dress(src) {
    cover.replaceChildren(); wash.replaceChildren(); css(box, '--deep', ''); if (!src) return;
    coverOf(src).then(img => { if (!img || src !== shown) return; css(box, '--deep', tones(img).dark); wash.replaceChildren(blurred(img)); cover.replaceChildren(h('img', { alt: '', draggable: 'false', src: img.src })); });
  }
  return { back: wash, about, lyrics: stage.el, button, moved: () => follow(),
    show(next) {
      const other = next?.key !== song?.key; song = next; unit.show(song); button.hidden = !song; box.classList.toggle('song', !!song); document.body.classList.toggle('gaming', !!song); if (!song) { dress(shown = null); ask(); return; }
      if (song.cover !== shown) dress(shown = song.cover); if (other) ask(); follow();
    },
    words(key, s) {
      if (key !== song?.key || !ctx.lyrics()) return; if (s.state !== 'found') { note({ instrumental: 'Instrumental', none: 'No lyrics found' }[s.state] ?? 'The lyrics library cannot be reached'); return; }
      sheet = s; now = -2; list.style.transform = ''; stage.write(s.lines.map(l => l.text)); lyrics.classList.toggle('free', !s.timed || !song.sure); lyrics.scrollTop = 0; follow();
    },
    stop() { clearInterval(timer); sized.disconnect(); ctx.send('lyrics', false); } };
}
