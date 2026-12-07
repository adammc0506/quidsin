import { describe, expect, it } from "vitest";
import { acca, accaSet, DEFAULT_SETTINGS, fixtureKey, isValue, type Leg } from "./data";

const g = (n: number) => ({ date: "2026-12-06", home: `H${n}`, away: `A${n}` }) as unknown as Leg["game"];
const leg = (n: number, label: string, p: number, odds: number): Leg => ({ league: n < 5 ? "E0" : "I1", game: g(n), label, p, odds, ev: p * odds - 1 });

describe("accas", () => {
  const pool = [
    leg(1, "Home", 0.7, 1.6), leg(1, "Over 2.5", 0.65, 1.7), leg(2, "Away", 0.6, 1.9), leg(3, "Home", 0.55, 2.0),
    leg(5, "Draw", 0.3, 3.6), leg(6, "Home", 0.5, 2.2), leg(7, "Under 2.5", 0.58, 1.95),
  ];
  it("uses one leg per match and multiplies odds and chances", () => {
    const a = acca(pool, 3, "likely", DEFAULT_SETTINGS)!;
    expect(new Set(a.legs.map((l) => l.game.home)).size).toBe(3);
    expect(a.legs[0].label).toBe("Home");
    expect(a.odds).toBeCloseTo(1.6 * 1.9 * 1.95, 9);
    expect(a.p).toBeCloseTo(0.7 * 0.6 * 0.58, 9);
    expect(a.ev).toBeCloseTo(a.p * a.odds - 1, 9);
  });
  it("value accas only use legs inside the value band", () => {
    const a = acca(pool, 3, "value", DEFAULT_SETTINGS)!;
    for (const l of a.legs) expect(isValue(l, DEFAULT_SETTINGS)).toBe(true);
  });
  it("suggested accas never share a match, with each other or with open picks", () => {
    const big: Leg[] = [];
    for (let n = 1; n <= 24; n++) {
      const gm = { league: "E0", date: "2026-12-12", home: `H${n}`, away: `A${n}` } as unknown as Leg["game"];
      big.push({ league: "E0", game: gm, label: "Home", p: 0.45 + (n % 7) * 0.03, odds: 2.6 - (n % 5) * 0.1, ev: 0 });
      big.push({ league: "E0", game: gm, label: "Under 2.5", p: 0.5 + (n % 4) * 0.04, odds: 2.15, ev: 0 });
    }
    for (const l of big) l.ev = l.p * l.odds - 1;
    const open = new Set([fixtureKey({ league: "E0", date: "2026-12-12", home: "H1", away: "A1" })]);
    const set = accaSet(big, DEFAULT_SETTINGS, open);
    const seen = new Set<string>();
    let total = 0;
    for (const a of Object.values(set)) {
      if (!a) continue;
      for (const l of a.legs) {
        const k = fixtureKey(l.game);
        expect(seen.has(k), `repeated ${k}`).toBe(false);
        expect(open.has(k)).toBe(false);
        seen.add(k);
        total++;
      }
    }
    expect(set.likely5 && set.likely3).toBeTruthy();
    expect(total).toBe(seen.size);
  });
  it("returns null when there aren't enough matches", () => {
    expect(acca(pool, 7, "value", DEFAULT_SETTINGS)).toBeNull();
    expect(acca(pool.slice(0, 2), 3, "likely", DEFAULT_SETTINGS)).toBeNull();
  });
  it("rejects edges that are too big to believe and long shots", () => {
    expect(isValue({ p: 0.6, ev: 0.5 }, DEFAULT_SETTINGS)).toBe(false);
    expect(isValue({ p: 0.1, ev: 0.1 }, DEFAULT_SETTINGS)).toBe(false);
    expect(isValue({ p: 0.5, ev: 0.08 }, DEFAULT_SETTINGS)).toBe(true);
  });
});
