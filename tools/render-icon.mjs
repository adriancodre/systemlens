import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process';
const [out, assets] = process.argv.slice(2), edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const p = (a, q) => [128 + Math.cos(a) * q, 128 + Math.sin(a) * q].map(v => v.toFixed(2)).join(' ');
function svg(small) { const R = 88, r = 38, blades = ['#4f93d8', '#6f86d8', '#9277d6', '#c8923a', '#b8a35a', '#2fa38a']; let b = '';
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, n = a + Math.PI / 3; b += `<path d="M${p(a, r)}L${p(a + 1.12, R)}A${R} ${R} 0 0 1 ${p(n + 1.12, R)}L${p(n, r)}Z" fill="${blades[i]}" stroke="#14171b" stroke-width="${small ? 9 : 5}" stroke-linejoin="round"/>`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#2a3037"/><stop offset="1" stop-color="#0f1215"/></linearGradient></defs><rect x="8" y="8" width="240" height="240" rx="52" fill="url(#g)" stroke="#3b434c" stroke-width="${small ? 0 : 3}"/>${b}</svg>`; }
fs.writeFileSync(path.join(assets, 'systemlens.svg'), svg(false));
const sizes = [16, 20, 24, 32, 48, 64, 128, 256], prof = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-')), pngs = [];
for (const z of sizes) { const f = path.join(prof, z + '.html'), png = path.join(prof, z + '.png'); fs.writeFileSync(f, `<style>*{margin:0}svg{display:block;width:${z}px;height:${z}px}</style>${svg(z < 40)}`);
  spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--user-data-dir=${prof}/p`, `--window-size=${Math.max(z, 1)},${z}`, `--screenshot=${png}`, 'file:///' + f.replaceAll('\\', '/')], { timeout: 20000 }); pngs.push(fs.readFileSync(png)); }
fs.copyFileSync(path.join(prof, '256.png'), path.join(assets, 'systemlens-256.png'));
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let off = head.length;
sizes.forEach((z, i) => { const o = 6 + i * 16; head[o] = head[o + 1] = z % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pngs[i].length, o + 8); head.writeUInt32LE(off, o + 12); off += pngs[i].length; });
fs.writeFileSync(out, Buffer.concat([head, ...pngs])); fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5 });
sizes.forEach((z, i) => console.log(z, pngs[i].readUInt32BE(16), pngs[i].readUInt32BE(20)));
