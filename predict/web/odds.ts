// Decimal <-> fractional odds, using the fractions UK bookmakers actually quote.

const LADDER: [number, number][] = [
  [1, 50], [1, 33], [1, 25], [1, 20], [1, 16], [1, 14], [1, 12], [1, 11], [1, 10], [1, 9], [1, 8], [2, 15], [1, 7], [2, 13], [1, 6], [2, 11], [1, 5], [2, 9], [1, 4], [2, 7], [3, 10], [1, 3], [4, 11], [3, 8], [2, 5], [4, 9], [1, 2],
  [8, 15], [4, 7], [8, 13], [4, 6], [8, 11], [4, 5], [5, 6], [10, 11], [1, 1], [21, 20], [11, 10], [6, 5], [5, 4], [11, 8], [7, 5], [6, 4], [8, 5], [13, 8], [7, 4], [15, 8],
  [2, 1], [85, 40], [9, 4], [5, 2], [11, 4], [3, 1], [10, 3], [7, 2], [4, 1], [9, 2], [5, 1], [11, 2], [6, 1], [13, 2], [7, 1], [15, 2], [8, 1], [17, 2], [9, 1], [10, 1],
  [11, 1], [12, 1], [14, 1], [16, 1], [18, 1], [20, 1], [22, 1], [25, 1], [28, 1], [33, 1], [40, 1], [50, 1], [66, 1], [80, 1], [100, 1],
];

/** Nearest bookmaker-style fraction, e.g. 3.5 -> "5/2", 2 -> "Evens". Very long odds round to whole numbers. */
export function fractional(decimal: number): string {
  if (!Number.isFinite(decimal) || decimal <= 1) return "–";
  const x = decimal - 1;
  if (x > 100) return `${Math.round(x)}/1`;
  let best = LADDER[0];
  for (const f of LADDER) if (Math.abs(f[0] / f[1] - x) < Math.abs(best[0] / best[1] - x)) best = f;
  return best[0] === best[1] ? "Evens" : `${best[0]}/${best[1]}`;
}

/** Accepts "2.5", "6/4", "evens" or "evs". Returns decimal odds, or null. */
export function parseOdds(s: string): number | null {
  const t = s.trim().toLowerCase();
  if (t === "evens" || t === "evs" || t === "ev") return 2;
  const f = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(t);
  if (f) return Number(f[2]) > 0 ? Number(f[1]) / Number(f[2]) + 1 : null;
  const d = Number(t);
  return Number.isFinite(d) && d > 1 ? d : null;
}
