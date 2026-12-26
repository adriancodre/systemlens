// The lyrics as one more device, on top of the meter: a slim karaoke machine with three rows of dots, the line being sung bright in the
// middle one. Its power key puts the lyrics away; the other keys only click, as the sound itself is never touched.
import { h, tr, attr, raw } from './util.js';
import { dotted } from './deck.js';
import { fits, written } from './dots.js';

const WIDE = 1000, MOST = 940, LIGHT = [1, .4];

export function karaoke(off) {
  const key = (cls, name, press) => h('button', { class: 'key ' + cls, tabindex: -1, 'aria-label': name, onclick: press }), toy = cls => { const b = key(cls, null, () => b.toggleAttribute('data-lit')); attr(b, 'aria-hidden', 'true'); return b; };
  const list = h('div', { class: 'lines' }), glass = h('div', { class: 'lyrics' }, list), name = h('b'), model = h('span', { class: 'model' });
  const caps = [['POWER', 9.7], ['KEY', 42.2], ['ECHO', 51.2], ['VOCAL', 58.7], ['MIC 1', 85.4], ['MIC 2', 89.6], ['LEVEL', 94.4]].map(([t, x]) => { const c = h('span', { class: x > 30 && x < 70 ? 'cap low' : 'cap', text: t }); c.style.left = x + '%'; return c; });
  const el = h('div', { class: 'karaoke', hidden: true, onclick: e => e.stopPropagation() }, name, model, glass, caps, key('power', 'Hide the lyrics', off), h('i', { class: 'lit' }), toy('down1'), toy('up1'), toy('echo'), toy('vocal'), h('i', { class: 'mic' }), h('i', { class: 'mic two' }), h('i', { class: 'dial' }));
  let ink = '255 200 112';
  function broken(words, high) { const rows = ['']; for (const word of words.split(' ')) { const more = (rows.at(-1) + ' ' + word).trim(); if (!rows.at(-1) || fits(more, MOST, high)) rows[rows.length - 1] = more; else rows.push(word); } return rows; }
  /** The words in dots; a line that is too long is broken between words, and set smaller when it would need more than the three rows. */
  function dots(p) {
    let high = 44, rows = broken(p.words, high); if (rows.length > 3) rows = broken(p.words, high = 32);
    p.replaceChildren(...rows.map(q => { let c = written(q, MOST, high, ink, true), wide = c && c.width / 2; if (!c) { const fine = dotted(q, MOST, high, 2, ink); c = fine.c; wide = fine.width; } c.style.width = wide / WIDE * 100 + '%'; return h('span', {}, c); }));
  }
  const line = words => { const p = h('p', { role: 'img' }); p.words = words || '· · ·'; attr(p, 'aria-label', p.words); dots(p); return p; };
  return { el, glass, list,
    dress(look) { attr(el, 'data-look', look); const digital = look === 'digital'; raw(name, digital ? 'LYRICS' : 'Lyrics'); raw(model, digital ? 'DIGITAL KARAOKE MACHINE' : 'KARAOKE MACHINE'); ink = digital ? '205 238 255' : '255 200 112'; for (const p of list.children) dots(p); },
    write(lines) { list.replaceChildren(...lines.map(line)); },
    note(text) { const p = line(tr(text)); p.className = 'notice'; list.replaceChildren(p); },
    /** Lights the line that is sung, or none before the first, and brings it to the middle row; one of several rows starts at the top. */
    light(now) {
      [...list.children].forEach((p, i) => { p.toggleAttribute('data-on', i === now); p.style.opacity = i === now ? 1 : LIGHT[Math.max(1, Math.abs(i - now))] ?? .12; });
      const p = list.children[Math.max(0, now)]; list.style.transform = `translateY(${Math.round((p.children.length > 1 ? 0 : (glass.clientHeight - p.offsetHeight) / 2) - p.offsetTop)}px)`;
    } };
}
