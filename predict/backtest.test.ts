import { describe, expect, it } from "vitest";
import { replay, score, type BtGame } from "./backtest";
import { expectancy, type Match } from "./engine";

// A small league with irregular dates, several games on the same day and different team strengths.
function league(): BtGame[] {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pois = (l: number) => { let k = 0, p = 1; const L = Math.exp(-l); for (;;) { p *= rnd(); if (p < L) return k; k++; } };
  const teams = "ABCDEFGH".split("");
  const out: BtGame[] = [];
  let t = Date.parse("2024-08-10");
  for (let r = 0; r < 6; r++) for (const h of teams) for (const a of teams) if (h !== a) {
    t += Math.floor(rnd() * 3) * 86400000;
    const s = (x: string) => 0.7 + teams.indexOf(x) / 10;
    out.push({ date: new Date(t).toISOString().slice(0, 10), season: "x", home: h, away: a, hg: pois(1.5 * s(h) / s(a)), ag: pois(1.1 * s(a) / s(h)), oddH: 2.2, oddD: 3.4, oddA: 3.3, oddOver: 1.9, oddUnder: 1.9 });
  }
  return out;
}

describe("replay", () => {
  const games = league();
  for (const prm of [
    { halfLifeDays: 120, priorGames: 4, minGames: 3, rho: 0, blend: 0 },
    { halfLifeDays: Infinity, priorGames: 0, minGames: 2, rho: 0, blend: 0 },
  ]) {
    it(`matches engine.expectancy exactly (half-life ${prm.halfLifeDays}, prior ${prm.priorGames})`, () => {
      const rows = replay(games, prm);
      expect(rows.length).toBeGreaterThan(200);
      for (const r of rows) {
        const e = expectancy(games as Match[], r.game.home, r.game.away, r.game.date, prm)!;
        expect(e).not.toBeNull();
        expect(Math.abs(r.lh - e.lambdaHome)).toBeLessThan(1e-9);
        expect(Math.abs(r.la - e.lambdaAway)).toBeLessThan(1e-9);
      }
      // and it skips exactly the matches expectancy refuses
      const skipped = games.filter((g) => !rows.some((r) => r.game === g));
      for (const g of skipped) expect(expectancy(games as Match[], g.home, g.away, g.date, prm)).toBeNull();
    });
  }
  it("blending moves probabilities towards the market and still sums to 1", () => {
    const [a] = replay(games, { halfLifeDays: 120, priorGames: 4, minGames: 3, rho: 0, blend: 0.5 });
    expect(a.p.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
    expect(Math.abs(a.p[0] - a.market![0])).toBeLessThan(Math.abs(a.model[0] - a.market![0]) + 1e-12);
  });
});

describe("score", () => {
  it("produces sane metrics", () => {
    const rows = replay(league(), { halfLifeDays: 180, priorGames: 4, minGames: 3, rho: 0, blend: 0 });
    const s = score(rows, { minEdge: 0.05, maxEdge: 0.3, minProb: 0.2 });
    expect(s.matches).toBe(rows.length);
    expect(s.logLoss).toBeGreaterThan(0.5);
    expect(s.logLoss).toBeLessThan(1.5);
    expect(s.calibration.reduce((t, b) => t + b.n, 0)).toBe(rows.length * 3);
    expect(s.value.won).toBeLessThanOrEqual(s.value.bets);
  });
});
