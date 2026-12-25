import { s, h, set, attr, css, show, temp, watt, pct, bytes, volt, ghz, level, boardKind, capacity } from './util.js';
import { color, mix, readable } from './palettes.js';

const shade = v => .10 + Math.min(1, Math.max(0, v / 100)) * .75;   // load -> fill strength

export function aperture(size = 24, open = .42) {
  // Six-blade iris: each blade edge runs from the rim to the corner of the opening.
  const R = 11, p = (a, q) => [12 + Math.cos(a) * q, 12 + Math.sin(a) * q].map(v => v.toFixed(2)).join(' ');
  const shape = o => { const r = R * o; let d = ''; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; d += `M${p(a, r)}L${p(a + 1.12, R)}`; } return d + `M${Array.from({ length: 6 }, (_, i) => p(i * Math.PI / 3, r)).join('L')}Z`; };
  const blades = s('path', { d: shape(open) }), svg = s('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'aperture', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 12, r: R }), blades);
  svg.openTo = o => css(blades, 'd', `path("${shape(o)}")`);
  return svg;
}

export function fan(cx, cy, r, blades = 9) {
  const g = s('g', { class: 'fan', transform: `translate(${cx} ${cy})` }), rotor = s('g', { class: 'rotor' });
  const q = a => `${(Math.cos(a) * r * .9).toFixed(2)} ${(Math.sin(a) * r * .9).toFixed(2)}`, k = a => `${(Math.cos(a) * r * .3).toFixed(2)} ${(Math.sin(a) * r * .3).toFixed(2)}`;
  for (let i = 0; i < blades; i++) {
    const a = i * 2 * Math.PI / blades, w = 2 * Math.PI / blades;
    rotor.append(s('path', { d: `M${k(a)}Q${(Math.cos(a + .1) * r * .62).toFixed(2)} ${(Math.sin(a + .1) * r * .62).toFixed(2)} ${q(a + .55)}A${r * .9} ${r * .9} 0 0 1 ${q(a + .55 + w * .62)}Q${(Math.cos(a + w * .72) * r * .62).toFixed(2)} ${(Math.sin(a + w * .72) * r * .62).toFixed(2)} ${k(a + w * .6)}Z` }));
  }
  g.append(s('circle', { r, class: 'ring' }), rotor, s('circle', { r: r * .28, class: 'hub' }));
  return g;
}

/** Processor package with one tile per core. Tiles fill with load and carry their clock. */
export function chip(cores, threads) {
  const rows = cores <= 2 ? 1 : cores <= 8 ? 2 : cores <= 18 ? 3 : cores <= 32 ? 4 : Math.ceil(Math.sqrt(cores / 3)), cols = Math.ceil(cores / rows);
  const el = h('div', { class: 'chip', style: `--cols:${cols};--rows:${rows}` }), tiles = [];
  for (let i = 0; i < cores; i++) {
    const fill = h('i'), load = h('b'), clock = h('span');
    el.append(h('div', { class: 'core' + (cols > 6 ? ' tight' : '') }, fill, h('em', { text: i + 1 }), load, clock)); tiles.push({ fill, load, clock });
  }
  return { el, update(cpu) {
    const per = Math.max(1, Math.round(cpu.threads.length / cores));
    // Hybrid processors have cores with one and with two threads; they are averaged evenly across tiles.
    tiles.forEach((t, i) => {
      const part = cpu.threads.slice(i * per, i * per + per), v = part.length ? part.reduce((a, b) => a + b, 0) / part.length : 0;
      css(t.fill, 'transform', `scaleX(${(v / 100).toFixed(3)})`); set(t.load, pct(v)); set(t.clock, cpu.clocks[i] ? (cpu.clocks[i] / 1000).toFixed(2) : '');
    });
  } };
}

/** Memory sticks whose chips light up with the share in use. */
export function dimms(info) {
  const slots = Math.max(info.dimmSlots, info.dimms.length, 1), used = slotMap(info), shown = Math.min(slots, 8);
  const chips = [], W = 300, H = 30, gap = 8, two = shown > 2, cols = two ? 2 : 1, rows = Math.ceil(shown / cols), cell = (W * 2 + 16) / cols - (two ? 16 : 0);
  const svg = s('svg', { viewBox: `0 0 ${W * 2 + 16} ${rows * (H + gap) - gap}`, class: 'dimms draw' });
  for (let i = 0; i < shown; i++) {
    const x = (i % cols) * (cell + 16), y = Math.floor(i / cols) * (H + gap), full = used.has(i);
    svg.append(s('path', { d: `M${x} ${y}h${cell}v${H}h${-cell * .46}v-4h-6v4h${-(cell * .54 - 6)}z`, class: full ? 'pcb' : 'ghost' }));
    if (!full) continue;
    for (let k = 0; k < 8; k++) { const c = s('rect', { x: x + 9 + k * (cell - 14) / 8, y: y + 5, width: (cell - 14) / 8 - 5, height: H - 14, rx: 1, class: 'ram' }); svg.append(c); chips.push(c); }
    svg.append(s('path', { d: `M${x + 8} ${y + H - 3.5}h${cell * .46}M${x + cell * .57} ${y + H - 3.5}h${cell * .4}`, class: 'pins' }));
  }
  return { el: svg, update(m) {
    const lit = m.used / m.total * chips.length;
    // memory is interleaved, so all sticks fill together
    chips.forEach((c, i) => { const order = (i % 8) * (chips.length / 8) + Math.floor(i / 8); css(c, 'fill-opacity', (Math.max(0, Math.min(1, lit - order)) * .85 + .08).toFixed(2)); });
  } };
}
export function slotMap(info) {
  const used = new Set(), n = info.dimmSlots || info.dimms.length;
  info.dimms.forEach((d, i) => {
    const ch = /channel\s*([a-h])/i.exec(d.bank + ' ' + d.slot)?.[1] ?? /(?:dimm|^)[_\s]?([a-h])\d?/i.exec(d.slot)?.[1], no = +(/(\d)\s*$/.exec(d.slot)?.[1] ?? 0);
    let k = ch ? (ch.toUpperCase().charCodeAt(0) - 65) * 2 + (/[a-h]\d$/i.test(d.slot) ? no - 1 : no) : no;
    if (!(k < n) || k < 0 || used.has(k)) k = [...Array(n).keys()].find(q => !used.has(q)) ?? i;
    used.add(k);
  });
  return used;
}

/** Graphics card seen from the fan side. */
export function card(fans, integrated) {
  if (integrated) return null;
  const n = Math.min(3, Math.max(2, fans || 2)), W = 560, H = 128, svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'card draw' });
  svg.append(
    s('path', { d: 'M6 2h8v124h-8v-14h-4v-96h4z', class: 'metal' }),
    s('path', { d: `M18 12h${W - 60}l14 12v74l-14 12H18z`, class: 'pcb' }),
    s('path', { d: `M110 110h170v8H110zM290 110h34v8h-34z`, class: 'pins-solid' }),
    s('path', { d: `M${W - 128} 4h54v8h-54z`, class: 'metal' }));
  const labels = [], step = (W - 74) / n;
  for (let i = 0; i < n; i++) {
    const cx = 24 + step * (i + .5); svg.append(fan(cx, 61, 43, 11));
  }
  const heat = s('path', { d: `M18 12h${W - 60}l14 12v74l-14 12H18z`, class: 'heat gpu' }); svg.insertBefore(heat, svg.children[2]);
  return { el: svg, labels, update(g) { css(heat, 'fill-opacity', (shade(g.load ?? 0) * .45).toFixed(3)); } };
}

export function drive(kind) {
  const svg = s('svg', { viewBox: '0 0 116 40', class: 'drive draw' });
  let fill;
  if (kind === 'nvme') {
    svg.append(s('path', { d: 'M1 7h113v10a3 3 0 0 0 0 6v10H1v-6h4v-3H1z', class: 'pcb' }), s('path', { d: 'M3 9v14M3 29v3', class: 'pins' }));
    fill = [[12, 20], [36, 30], [70, 30]].map(([x, w]) => { const r = s('rect', { x, y: 12, width: w, height: 16, rx: 1, class: 'io' }); svg.append(r); return r; });
  } else if (kind === 'hdd') {
    svg.append(s('rect', { x: 1, y: 1, width: 58, height: 38, rx: 3, class: 'pcb' }), s('circle', { cx: 25, cy: 20, r: 16, class: 'io' }), s('circle', { cx: 25, cy: 20, r: 4, class: 'hub' }), s('path', { d: 'M52 33L33 20', class: 'arm' }));
    fill = [svg.children[1]];
  } else {
    svg.append(s('rect', { x: 1, y: 1, width: 58, height: 38, rx: 3, class: 'pcb' }));
    fill = [s('rect', { x: 8, y: 8, width: 44, height: 24, rx: 1.5, class: 'io' })]; svg.append(fill[0], s('path', { d: 'M5 4.5h.1M55 4.5h.1M5 35.5h.1M55 35.5h.1', class: 'screws' }));
  }
  if (kind !== 'nvme') svg.setAttribute('viewBox', '-28 0 116 40');
  return { el: svg, update(d) { const v = (.12 + Math.min(1, d.active / 100) * .75).toFixed(2); fill.forEach(f => css(f, 'fill-opacity', v)); } };
}

/**
 * The board itself: schematic plan of the user's machine, built from what it actually has fitted.
 * Copper brightens with the traffic it carries.
 */
export function board(info, snap) {
  const svg = s('svg', { viewBox: '0 0 800 566', class: 'board draw' }), add = (...k) => svg.append(...k);
  const nvme = snap.disks.filter(d => d.kind === 'nvme'), sata = snap.disks.filter(d => d.bus === 'SATA');
  const m2Slots = Math.min(3, Math.max(nvme.length, info.expansionSlots.filter(x => /m\.?2/i.test(x)).length || (nvme.length ? 1 : 0)));
  const pcie = info.expansionSlots.filter(x => /pci/i.test(x)), hasGpu = snap.gpus.some(g => !g.integrated), gpu = snap.gpus.find(g => !g.integrated) ?? snap.gpus[0];
  const slots = Math.min(8, info.dimmSlots || info.dimms.length || 2), used = slotMap(info);

  add(s('rect', { x: 190, y: 6, width: 420, height: 548, rx: 7, class: 'pcb main' }));
  for (const [x, y] of [[206, 24], [594, 24], [206, 262], [594, 262], [206, 536], [594, 536]]) add(s('circle', { cx: x, cy: y, r: 5, class: 'hole' }));

  // copper
  const trace = (d, n = 3, dx = 0, dy = 5) => { const g = s('g', { class: 'copper' }); for (let i = 0; i < n; i++) g.append(s('path', { d, transform: `translate(${i * dx} ${i * dy})` })); add(g); return g; };
  const tMem = trace('M432 96H466', 9, 0, 9), tGpu = trace('M330 204V270', 8, 9, 0), tM2 = trace('M300 204V214L290 224V228', 3, -6, 0);
  const tHub = trace('M412 204V336L440 364V380H496', 3, 7, 0), tSata = trace(info.laptop && !sata.length ? 'M0 0' : 'M570 404H586', 5, 0, 7);

  // rear ports
  const io = [[20, 26], [50, 34], [90, 22], [118, 22], [146, 30], [182, 34]]; io.forEach(([y, hh]) => add(s('rect', { x: 184, y: y + 14, width: 46, height: hh - 4, rx: 2, class: 'metal' })));
  // regulator heatsinks
  const vrm = s('g', { class: 'sink' }, s('rect', { x: 246, y: 44, width: 34, height: 156, rx: 3 }), s('rect', { x: 292, y: 20, width: 146, height: 30, rx: 3 }));
  for (let y = 54; y < 196; y += 10) vrm.append(s('path', { d: `M250 ${y}h26` })); for (let x = 302; x < 434; x += 10) vrm.append(s('path', { d: `M${x} 24v22` })); add(vrm);
  // processor
  const die = s('rect', { x: 320, y: 88, width: 90, height: 90, rx: 6, class: 'heat cpu' }), dieT = s('text', { x: 365, y: 131, class: 'big mid' }), dieL = s('text', { x: 365, y: 154, class: 'sub mid' });
  add(s('rect', { x: 298, y: 66, width: 134, height: 134, rx: 5, class: 'metal' }), s('path', { d: 'M438 78v110', class: 'lever' }), s('rect', { x: 320, y: 88, width: 90, height: 90, rx: 6, class: 'ihs' }), die, dieT, dieL);
  // memory
  const ram = [];
  for (let i = 0; i < slots; i++) {
    const w = slots > 4 ? 8 : 13, x = 470 + i * (slots > 4 ? 13 : 25);
    add(s('rect', { x, y: 40, width: w, height: 196, rx: 2, class: used.has(i) ? 'slot' : 'slot empty' }), s('path', { d: `M${x - 1} 37h${w + 2}M${x - 1} 239h${w + 2}`, class: 'clip' }));
    if (used.has(i)) { const box = { x: x + 2, y: 42, width: w - 4, height: 192, rx: 1 }, f = s('rect', { ...box, class: 'fill' }); add(s('rect', { ...box, class: 'stick' }), f, s('path', { d: [90, 138, 186].map(y => `M${x + 2} ${y}h${w - 4}`).join(''), class: 'marks' })); ram.push(f); }   // fills from the bottom with the memory in use; a mark at every quarter
  }
  if (!info.laptop) {
  add(s('rect', { x: 582, y: 92, width: 20, height: 96, rx: 2, class: 'conn' })); for (let y = 98; y < 184; y += 7.6) add(s('path', { d: `M586 ${y}h4M594 ${y}h4`, class: 'pins' }));
  add(s('rect', { x: 212, y: 14, width: 46, height: 16, rx: 2, class: 'conn' }));
  }

  // M.2
  const m2Y = [226, 372, 462], m2 = [];
  for (let i = 0; i < m2Slots; i++) {
    const y = m2Y[i], d = nvme[i];
    add(s('rect', { x: 262, y, width: 186, height: 26, rx: 2, class: d ? 'slot' : 'slot empty' }), s('circle', { cx: 440, cy: y + 13, r: 3.4, class: 'hole' }));
    if (d) { const f = [[270, 26], [304, 56], [368, 56]].map(([x, w]) => { const r = s('rect', { x, y: y + 5, width: w, height: 16, rx: 1, class: 'heat io' }); add(r); return r; }); m2.push({ f, id: d.id, y }); }
  }
  // expansion slots and the card sitting in the first one
  const pcieY = [286, 412, 436, 500]; pcie.slice(0, 4).forEach((n, i) => { if (i || !hasGpu) add(s('rect', { x: 226, y: pcieY[i], width: /x16/i.test(n) ? 214 : /x4/i.test(n) ? 88 : 52, height: 11, rx: 2, class: 'slot empty' })); });
  let gHeat; if (hasGpu) {
    add(s('path', { d: 'M196 268h9v88h-9z', class: 'metal' }), s('path', { d: 'M206 272h344l8 8v64l-8 8H206z', class: 'cardbody' }));
    gHeat = s('path', { d: 'M206 272h344l8 8v64l-8 8H206z', class: 'heat gpu' }); add(gHeat, fan(268, 312, 32, 9), fan(380, 312, 32, 9), fan(492, 312, 32, 9));
  }
  // chipset and drive ports
  const hub = s('g', { class: 'sink' }, s('rect', { x: 498, y: 382, width: 72, height: 72, rx: 4 })); for (let x = 508; x < 566; x += 9) hub.append(s('path', { d: `M${x} 388v${info.boardChip ? 18 : 60}M${x} 430v18` })); add(hub);
  if (info.boardChip) add(s('text', { x: 534, y: 424, class: 'lbl mid', text: info.boardChip }));
  const ports = []; for (let i = 0; i < (info.laptop && !sata.length ? 0 : 4); i++) { const r = s('rect', { x: 588, y: 382 + i * 20, width: 18, height: 15, rx: 2, class: i < sata.length ? 'heat io on' : 'conn' }); add(s('rect', { x: 588, y: 382 + i * 20, width: 18, height: 15, rx: 2, class: 'conn' }), r); ports.push(r); }
  for (const [x, w] of [[230, 40], [278, 30], [330, 34], [372, 34], [430, 20], [462, 20], [500, 56]]) add(s('rect', { x, y: 530, width: w, height: 11, rx: 1.5, class: 'conn' }));

  // callouts: leader line, name, value
  const notes = {}, note = (id, side, y, path, name) => {
    const left = side === 'l', x = left ? 160 : 640, value = s('text', { x, y: y + 20, class: 'val' + (left ? ' end' : '') }), title = s('text', { x, y, class: 'lbl' + (left ? ' end' : ''), text: name }), extra = s('text', { x, y: y + 37, class: 'sub' + (left ? ' end' : '') });
    const m = /^M([\d.]+) ([\d.]+)/.exec(path); add(s('path', { d: path + (left ? `H170` : `H630`), class: 'leader' }), s('circle', { cx: m[1], cy: m[2], r: 3, class: 'pin' }), title, value, extra);
    notes[id] = { title, value, extra };
  };
  const vrmT = snap.board.temps.find(t => boardKind(t.name) === 'vrm'), hubT = snap.board.temps.find(t => /chipset|pch|tsensor/i.test(t.name)), sysT = snap.board.temps.find(t => /mother|system|board|mainboard/i.test(t.name));
  if (vrmT) note('vrm', 'l', 60, 'M263 76L240 56', 'Regulators');
  note('bios', 'l', 142, 'M207 152L200 138', 'Firmware');
  if (m2[0]) note('m0', 'l', 232, 'M283 239H252L244 230', 'M.2 slot 1');
  if (gpu && hasGpu) note('gpu', 'l', 318, 'M220 314', gpu.name.replace(/^(AMD|NVIDIA|Intel)\s+(Radeon|GeForce)?\s*/i, ''));
  if (m2[1]) note('m1', 'l', 404, 'M283 385L262 400', 'M.2 slot 2');
  if (m2[2]) note('m2', 'l', 486, 'M283 475L262 482', 'M.2 slot 3');
  if (info.dimms.length) note('ram', 'r', 60, `M${476 + [...used].pop() * (slots > 4 ? 13 : 25)} 56`, `${info.dimms[0].type} ${info.dimms[0].speed || ''}`.trim());
  if (snap.board.voltages.length) note('volt', 'r', 146, 'M592 142', 'Supply rails');
  if (sysT) note('sys', 'r', 244, 'M594 240', 'Board'); else if (snap.board.temps.length) note('sys', 'r', 244, 'M594 240', 'Board sensors');
  if (hubT) note('hub', 'r', 332, 'M560 392L602 328', 'Chipset');
  if (sata.length) note('sata', 'r', 412, 'M597 408', sata.length > 1 ? `SATA, ${sata.length} drives` : 'SATA drive');
  if (snap.board.fans.length) note('fan', 'r', 496, 'M528 535L560 492', 'Fan headers');

  const val = (id, text, sub, lv = '') => { const n = notes[id]; if (!n) return; set(n.value, text); set(n.extra, sub ?? ''); attr(n.value, 'data-level', lv); };
  return { el: svg, update(x) {
    const c = x.cpu, G = x.gpus.find(g => !g.integrated), m = x.memory, find = (a, t) => a.find(q => t && q.name === t.name)?.value;
    css(die, 'fill-opacity', shade(c.load).toFixed(2)); set(dieT, c.temp ? temp(c.temp) : pct(c.load)); set(dieL, c.temp ? pct(c.load) : 'load'); const hot = level('cpu', c.temp), fill = mix(color.well, color.c1, shade(c.load)); css(dieT, 'fill', readable(fill, hot ? color[hot] : color.ink)); css(dieL, 'fill', readable(fill, color.ink));
    ram.forEach(f => css(f, 'transform', `scaleY(${Math.min(1, m.used / m.total).toFixed(3)})`)); val('ram', bytes(m.used), `${pct(m.used / m.total * 100)} of ${bytes(m.total, 0)}`);
    if (G) { css(gHeat, 'fill-opacity', (shade(G.load ?? 0) * .6).toFixed(2)); val('gpu', [temp(G.temp), watt(G.power)].filter(q => q !== '–').join('  '), pct(G.load) + ' load', level('gpu', G.temp)); }
    m2.forEach((q, i) => { const d = x.disks.find(z => z.id === q.id); if (!d) return; q.f.forEach(f => css(f, 'fill-opacity', shade(d.active).toFixed(2))); val('m' + i, temp(d.temp), d.name.split(' ').slice(0, 2).join(' '), level('nvme', d.temp)); });
    const v = find(x.board.temps, vrmT); val('vrm', temp(v), '', level('vrm', v)); if (sysT) val('sys', temp(find(x.board.temps, sysT)), ''); else { const all = x.board.temps.map(t => t.value); if (all.length) val('sys', all.length > 1 ? `${temp(Math.min(...all))} to ${temp(Math.max(...all))}` : temp(all[0]), all.length > 1 ? `${all.length} readings` : ''); } val('hub', temp(find(x.board.temps, hubT)), '');
    val('bios', info.biosVersion || '–', info.biosDate);
    const rail = [/12\s?v/i, /\+5/, /3\.3/].map(r => x.board.voltages.find(q => r.test(q.name))).find(Boolean) ?? x.board.voltages[0], five = x.board.voltages.find(q => /\+?5\s?v/i.test(q.name)); if (rail) val('volt', volt(rail.value), five && five !== rail ? `${volt(five.value)} on the 5 V rail` : rail.name);
    if (x.board.fans.length) val('fan', `${Math.round(Math.max(...x.board.fans.map(f => f.value)))} rpm`, `${x.board.fans.length} connected, fastest`);
    const sd = x.disks.filter(d => d.bus === 'SATA'); sd.slice(0, 4).forEach((d, i) => css(ports[i], 'fill-opacity', shade(d.active).toFixed(2))); if (sd.length) val('sata', temp(Math.max(...sd.map(d => d.temp ?? NaN).filter(Number.isFinite))).replace('-Infinity°', '–'), [...new Set(sd.flatMap(d => d.volumes.map(q => q.letter)))].join(' '));
    const heat = q => (.16 + Math.min(1, q) * .8).toFixed(2);
    css(tMem, 'opacity', heat(c.load / 100)); css(tGpu, 'opacity', heat((G?.load ?? 0) / 100)); css(tM2, 'opacity', heat((x.disks.find(d => d.id === m2[0]?.id)?.active ?? 0) / 100));
    css(tHub, 'opacity', heat(Math.max(0, ...x.disks.filter(d => d.id !== m2[0]?.id).map(d => d.active)) / 100)); css(tSata, 'opacity', heat(Math.max(0, ...sd.map(d => d.active)) / 100));
  } };
}
