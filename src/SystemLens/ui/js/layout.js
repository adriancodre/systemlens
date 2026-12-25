// Chooses columns for whatever is visible: every split is scored on how even the columns are and how far each
// section moves from the place it normally has. With at most eleven sections that is a few milliseconds of work.
export function arrange(sections, width, height) {
  const n = sections.length; if (!n) return [];
  const most = width < 760 ? 1 : width < 1240 ? 2 : width > 2700 ? 4 : 3, k = Math.min(most, n <= 2 ? n : n === 3 ? Math.min(3, most) : most);
  if (k === 1) return [sections];
  const total = sections.reduce((a, s) => a + s.weight, 0), target = total / k, pick = new Array(n).fill(0); let best = Infinity, answer;
  const sums = new Array(k).fill(0);
  (function go(i, cost) {
    if (cost >= best) return;
    if (i === n) { let c = cost; for (const s of sums) { if (!s) return; c += ((s - target) / target) ** 2 * 4; } if (c < best) { best = c; answer = pick.slice(); } return; }
    for (let c = 0; c < k; c++) { const home = sections[i].col / 2 * (k - 1); pick[i] = c; sums[c] += sections[i].weight; go(i + 1, cost + Math.abs(c - home) * .22); sums[c] -= sections[i].weight; }
  })(0, 0);
  return Array.from({ length: k }, (_, c) => sections.filter((_, i) => answer[i] === c));
}
