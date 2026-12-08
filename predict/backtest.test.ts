import { describe, expect, it } from "vitest";
import { expectedFor, replay, score, type BtGame } from "./backtest";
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

import { accaBacktest, weekOf, type BtRow } from "./backtest";
describe("acca back-test", () => {
  const row = (date: string, home: string, outcome: 0 | 1 | 2, p: [number, number, number], odds: [number, number, number]): BtRow => ({
    game: { date, season: "s", home, away: home + "x", hg: outcome === 0 ? 2 : outcome === 1 ? 1 : 0, ag: outcome === 2 ? 2 : outcome === 1 ? 1 : 0, oddH: odds[0], oddD: odds[1], oddA: odds[2], oddOver: null, oddUnder: null },
    lh: 1, la: 1, model: p, over: 0.5, market: null, marketOver: null, p, pOver: 0.5, outcome, over25: false,
  });
  it("groups by week starting Monday", () => {
    expect(weekOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekOf("2026-11-30")).toBe("2026-11-30"); // Monday
  });
  it("one leg per match, pays only when every leg wins", () => {
    const week1 = [row("2026-12-05", "A", 0, [0.7, 0.2, 0.1], [1.5, 4, 6]), row("2026-12-05", "B", 0, [0.6, 0.25, 0.15], [1.8, 3.6, 5]), row("2026-12-06", "C", 2, [0.65, 0.2, 0.15], [1.6, 4, 5.5])];
    const week2 = [row("2026-12-12", "D", 0, [0.7, 0.2, 0.1], [1.5, 4, 6]), row("2026-12-12", "E", 0, [0.6, 0.25, 0.15], [2, 3.6, 5]), row("2026-12-13", "F", 0, [0.65, 0.2, 0.15], [1.6, 4, 5.5])];
    const r = accaBacktest([...week1, ...week2], { size: 3, mode: "likely", rule: { minEdge: 0.05, maxEdge: 0.3, minProb: 0.2 }, minOdds: 1.2 });
    expect(r.total.accas).toBe(2);
    expect(r.total.landed).toBe(1);
    expect(r.total.oneShort).toBe(1);
    expect(r.total.profit).toBeCloseTo(1.5 * 2 * 1.6 - 1 - 1, 9);
  });
  it("skips weeks without enough legs", () => {
    const r = accaBacktest([row("2026-12-05", "A", 0, [0.7, 0.2, 0.1], [1.5, 4, 6])], { size: 3, mode: "likely", rule: { minEdge: 0.05, maxEdge: 0.3, minProb: 0.2 }, minOdds: 1.2 });
    expect(r.total.accas).toBe(0);
  });
});

describe("model v2 (all games, shots on target)", () => {
  it("the live app's expected goals match the back-test exactly", () => {
    const teams = ["A", "B", "C", "D", "E", "F"];
    const games = [] as Parameters<typeof replay>[0];
    let day = Date.parse("2024-08-01");
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let round = 0; round < 30; round++) {
      const date = new Date(day).toISOString().slice(0, 10);
      for (let i = 0; i < 3; i++) {
        const h = teams[(round + i) % 6], a = teams[(round + i + 3) % 6];
        games.push({ date, season: "2024-25", home: h, away: a, hg: Math.floor(rnd() * 4), ag: Math.floor(rnd() * 3), hst: Math.floor(rnd() * 8), ast: Math.floor(rnd() * 6),
          oddH: null, oddD: null, oddA: null, oddOver: null, oddUnder: null });
      }
      day += 7 * 86400000;
    }
    const prm = { halfLifeDays: 180, priorGames: 2, minGames: 3, rho: -0.05, blend: 0, venue: 0, sot: 0.7 };
    const rows = replay(games, prm);
    expect(rows.length).toBeGreaterThan(20);
    for (const r of rows.slice(-10)) {
      const [x] = expectedFor(games.filter((g) => g.date < r.game.date), [{ home: r.game.home, away: r.game.away, date: r.game.date }], prm);
      expect(x!.eh).toBeCloseTo(r.lh, 12);
      expect(x!.ea).toBeCloseTo(r.la, 12);
    }
    // and it differs from the original model
    const old = replay(games, { ...prm, venue: 1, sot: 0 });
    expect(old.at(-1)!.lh).not.toBeCloseTo(rows.at(-1)!.lh, 6);
  });
});
