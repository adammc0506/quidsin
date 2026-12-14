// X01 darts rules: busts, legs, turns, stats and checkout routes. Pure, so it's easy to test.

/** Visit totals you can't score with three darts. */
export const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
/** Remainders you can't check out in three darts on a double. */
export const BOGEY = new Set([159, 162, 163, 165, 166, 168, 169]);

export const validVisit = (n: number) => Number.isInteger(n) && n >= 0 && n <= 180 && !IMPOSSIBLE.has(n);
export const canCheckout = (rem: number, doubleOut: boolean) => (doubleOut ? rem >= 2 && rem <= 170 && !BOGEY.has(rem) : rem >= 1 && rem <= 180 && !IMPOSSIBLE.has(rem));

export type Rules = { start: number; doubleOut: boolean; legsToWin: number };
export type Visit = { playerId: string; score: number; darts: number; bust: boolean };
export type PlayerStat = {
  id: string; remaining: number; legs: number; dartsThrown: number; pointsScored: number; average: number;
  first9: number; tons: number; tonForties: number; oneEighties: number; bestCheckout: number; lastScore: number | null;
};

/** What a visit does from `remaining`: the scored points stand, it checks out, or it's a bust. */
export function judge(remaining: number, score: number, doubleOut: boolean): "ok" | "out" | "bust" {
  const left = remaining - score;
  if (left < 0) return "bust";
  if (left === 0) return canCheckout(score, doubleOut) ? "out" : "bust";
  if (left === 1 && doubleOut) return "bust";
  return "ok";
}

/**
 * Replays every visit. Players throw in order; each leg the starting player moves one along.
 * Stats count the whole match. The three-dart average is points scored per dart × 3 (busts count as 0 for 3 darts).
 */
export function replay(rules: Rules, players: string[], visits: Visit[]) {
  const n = players.length;
  const stats = new Map<string, PlayerStat>(players.map((id) => [id, {
    id, remaining: rules.start, legs: 0, dartsThrown: 0, pointsScored: 0, average: 0, first9: 0, tons: 0, tonForties: 0, oneEighties: 0, bestCheckout: 0, lastScore: null,
  }]));
  const first9 = new Map(players.map((id) => [id, { pts: 0, visits: 0 }]));
  let leg = 1, starter = 0, turn = 0, winner: string | null = null;
  const legsPlayed: { leg: number; winner: string; darts: number }[] = [];
  const legVisits = new Map(players.map((id) => [id, 0]));
  let legDarts = new Map(players.map((id) => [id, 0]));
  for (const v of visits) {
    if (winner) break;
    const p = stats.get(v.playerId)!;
    const scored = v.bust ? 0 : v.score;
    p.dartsThrown += v.darts;
    p.pointsScored += scored;
    p.lastScore = v.bust ? 0 : v.score;
    legDarts.set(v.playerId, (legDarts.get(v.playerId) ?? 0) + v.darts);
    const lv = (legVisits.get(v.playerId) ?? 0) + 1;
    legVisits.set(v.playerId, lv);
    if (lv <= 3) { const f = first9.get(v.playerId)!; f.pts += scored; f.visits++; }
    if (!v.bust) {
      if (v.score === 180) p.oneEighties++;
      else if (v.score >= 140) p.tonForties++;
      else if (v.score >= 100) p.tons++;
      p.remaining -= v.score;
    }
    if (!v.bust && p.remaining === 0) {
      p.legs++;
      p.bestCheckout = Math.max(p.bestCheckout, v.score);
      legsPlayed.push({ leg, winner: v.playerId, darts: legDarts.get(v.playerId)! });
      if (p.legs >= rules.legsToWin) { winner = v.playerId; break; }
      leg++;
      starter = (starter + 1) % n;
      turn = starter;
      for (const s of stats.values()) s.remaining = rules.start;
      for (const id of players) legVisits.set(id, 0);
      legDarts = new Map(players.map((id) => [id, 0]));
      continue;
    }
    turn = (players.indexOf(v.playerId) + 1) % n;
  }
  for (const p of stats.values()) {
    p.average = p.dartsThrown ? Math.round((p.pointsScored / p.dartsThrown) * 300) / 100 : 0;
    const f = first9.get(p.id)!;
    p.first9 = f.visits ? Math.round((f.pts / f.visits) * 100) / 100 : 0;
  }
  return { leg, starter: players[starter], toThrow: winner ? null : players[turn], winner, legsPlayed, stats: players.map((id) => stats.get(id)!) };
}

// ---- checkout routes ----

type Dart = { label: string; value: number; double: boolean };
const singles: Dart[] = [...Array.from({ length: 20 }, (_, i) => ({ label: `${20 - i}`, value: 20 - i, double: false })), { label: "25", value: 25, double: false }];
const trebles: Dart[] = Array.from({ length: 20 }, (_, i) => ({ label: `T${20 - i}`, value: 3 * (20 - i), double: false }));
// Favourite doubles first, the way players aim.
const doubles: Dart[] = [20, 16, 18, 12, 10, 8, 14, 19, 17, 15, 13, 11, 9, 7, 6, 5, 4, 3, 2, 1].map((d) => ({ label: `D${d}`, value: 2 * d, double: true }));
const bull: Dart = { label: "Bull", value: 50, double: true };
const setup = [...trebles, bull, ...singles];
// Setting up a double with the second-last dart: a single is easier to hit than a treble of the same value (3, not T1).
const setupSingleFirst = [...singles, ...trebles, bull];

/** A checkout route for `rem` in up to `darts` darts, e.g. ["T20", "T20", "Bull"], or null. */
export function checkoutRoute(rem: number, doubleOut: boolean, darts = 3): string[] | null {
  if (!canCheckout(rem, doubleOut)) return null;
  const finishers = doubleOut ? [...doubles, bull] : [...trebles, bull, ...doubles, ...singles];
  const fin = (r: number) => finishers.find((d) => d.value === r);
  const one = fin(rem);
  if (one) return [one.label];
  if (darts >= 2) {
    // Prefer leaving a favourite double; try the biggest set-up dart first.
    for (const d of finishers) {
      const first = setupSingleFirst.find((s) => s.value === rem - d.value);
      if (first) return [first.label, d.label];
    }
  }
  if (darts >= 3) {
    for (const a of setup) {
      const r = rem - a.value;
      if (r < 2) continue;
      const rest = checkoutRoute(r, doubleOut, 2);
      if (rest && rest.length === 2) return [a.label, ...rest];
    }
  }
  return null;
}
