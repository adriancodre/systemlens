// Figures that change every second pull the eye. The dashboards show the average of the last few seconds instead,
// and only as often as the user likes; measuring, charts and alerts go on every second.
export const PACE = { slow: 6000, medium: 3000, fast: 0 };

const mean = list => { const v = list.filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : list.at(-1); };
/** One snapshot that stands for several: the newest, with the restless readings averaged. */
export function settle(list) {
  const x = list.at(-1); if (list.length < 2) return x;
  const over = (now, pick, keys) => now && ({ ...now, ...Object.fromEntries(keys.filter(k => typeof now[k] === 'number').map(k => [k, mean(list.map(q => pick(q)?.[k]))])) });
  const each = (from, id, keys) => from(x).map(one => over(one, q => from(q).find(o => o[id] === one[id]), keys));
  return { ...x, game: over(x.game, q => q.game, ['fps', 'low']),
    cpu: over(x.cpu, q => q.cpu, ['load', 'temp', 'power', 'clock', 'voltage']), memory: over(x.memory, q => q.memory, ['used', 'available', 'cached', 'commit']),
    gpus: each(q => q.gpus, 'id', ['load', 'temp', 'hotSpot', 'memTemp', 'clock', 'memClock', 'power', 'vramUsed']), disks: each(q => q.disks, 'id', ['read', 'write', 'active', 'temp']), nets: each(q => q.nets, 'id', ['down', 'up']),
    board: { ...x.board, temps: each(q => q.board.temps, 'name', ['value']), fans: each(q => q.board.fans, 'name', ['value']), voltages: each(q => q.board.voltages, 'name', ['value']) } };
}
