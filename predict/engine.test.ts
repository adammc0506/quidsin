import { describe, expect, it } from "vitest";
import { countLines, ev, expectancy, fairProbs, kelly, markets, overround, poissonPmf, scoreGrid, sumWhere, type Match } from "./engine";

const close = (a: number, b: number, d = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(d);

describe("bug 1: no draw inflation from a truncated grid", () => {
  it("grid sums to 1 and 1X2 sums to 1", () => {
    for (const [h, a] of [[1.5, 1.2], [3.8, 0.4], [0.3, 0.2], [5, 4]]) {
      const g = scoreGrid(h, a);
      close(g.flat().reduce((s, v) => s + v, 0), 1);
      const m = markets(g);
      close(m.home + m.draw + m.away, 1);
    }
  });
  it("draw is the diagonal sum, matching the exact infinite-series value closely", () => {
    // exact P(draw) = sum_k P_h(k) P_a(k) to 60 terms
    const exact = (lh: number, la: number) => {
      const ph = poissonPmf(lh, 60), pa = poissonPmf(la, 60);
      return ph.reduce((s, v, k) => s + v * pa[k], 0);
    };
    for (const [h, a] of [[1.5, 1.2], [3.5, 3.0]]) close(markets(scoreGrid(h, a)).draw, exact(h, a), 1e-9);
  });
  it("high-scoring games do not push probability into the draw", () => {
    const m = markets(scoreGrid(4.5, 4.0));
    const legacyStyleDraw = 1 - m.home - m.away; // what the workbook did, on a 6x6 grid
    const g7 = scoreGrid(4.5, 4.0).slice(0, 7).map((r) => r.slice(0, 7));
    const legacyDraw = 1 - sumWhere(g7, (h, a) => h > a) - sumWhere(g7, (h, a) => h < a);
    expect(legacyDraw).toBeGreaterThan(m.draw + 0.05); // shows the old bug was real
    close(legacyStyleDraw, m.draw, 1e-9);
  });
});

describe("bug 2: BTTS and 0-0", () => {
  const lh = 1.5, la = 1.2;
  const m = markets(scoreGrid(lh, la));
  it("BTTS Yes matches (1 - e^-lh)(1 - e^-la)", () => close(m.bttsYes, (1 - Math.exp(-lh)) * (1 - Math.exp(-la)), 1e-9));
  it("Draw & BTTS No is exactly P(0-0)", () => close(m.resultBtts.drawNo, scoreGrid(lh, la)[0][0]));
  it("Draw & BTTS Yes is the sum of 1-1 upwards (10-10 and beyond)", () => {
    const g = scoreGrid(lh, la);
    expect(g.length).toBeGreaterThanOrEqual(11);
    close(m.resultBtts.drawYes, g.slice(1).reduce((s, row, i) => s + row[i + 1], 0));
  });
  it("result x BTTS cells sum to 1 and draw parts add to the draw", () => {
    const r = m.resultBtts;
    close(r.homeYes + r.homeNo + r.drawYes + r.drawNo + r.awayYes + r.awayNo, 1);
    close(r.drawYes + r.drawNo, m.draw);
  });
});

describe("bug 3: Draw No Bet is not Double Chance", () => {
  const m = markets(scoreGrid(1.6, 1.1));
  it("DNB home = H / (H + A)", () => close(m.drawNoBet.home, m.home / (m.home + m.away)));
  it("DNB sides add to 1", () => close(m.drawNoBet.home + m.drawNoBet.away, 1));
  it("Double Chance is separate and correct", () => {
    close(m.doubleChance["1X"], m.home + m.draw);
    close(m.doubleChance.X2, m.draw + m.away);
    close(m.doubleChance["12"], m.home + m.away);
    expect(m.drawNoBet.home).toBeLessThan(m.doubleChance["1X"]);
  });
});

describe("other markets", () => {
  it("over/under lines are complementary and decreasing", () => {
    const m = markets(scoreGrid(1.4, 1.1));
    close(m.over["2.5"] + m.under["2.5"], 1);
    expect(m.over["1.5"]).toBeGreaterThan(m.over["2.5"]);
  });
  it("count lines: under + exactly + over = 1", () => {
    for (const r of countLines(10.2, 8)) close(r.under + r.exactly + r.over, 1);
  });
  it("Dixon-Coles keeps the grid normalised and raises 0-0 when rho < 0", () => {
    const g0 = scoreGrid(1.3, 1.0), g1 = scoreGrid(1.3, 1.0, -0.1);
    close(g1.flat().reduce((s, v) => s + v, 0), 1);
    expect(g1[0][0]).toBeGreaterThan(g0[0][0]);
  });
});

describe("expectancy", () => {
  const hist: Match[] = [];
  const teams = ["A", "B", "C", "D"];
  let day = 1;
  for (let r = 0; r < 4; r++) for (const h of teams) for (const a of teams) if (h !== a) {
    hist.push({ date: `2026-0${1 + (day % 9)}-${String(1 + (day % 27)).padStart(2, "0")}`, home: h, away: a, hg: h === "A" ? 3 : 1, ag: 1 });
    day++;
  }
  it("strong home attack gives a higher home expectancy", () => {
    const e = expectancy(hist, "A", "B", "2026-12-01", { halfLifeDays: Infinity, priorGames: 0, minGames: 3 })!;
    const f = expectancy(hist, "C", "B", "2026-12-01", { halfLifeDays: Infinity, priorGames: 0, minGames: 3 })!;
    expect(e.lambdaHome).toBeGreaterThan(f.lambdaHome);
  });
  it("shrinkage pulls extremes towards the league average", () => {
    const raw = expectancy(hist, "A", "B", "2026-12-01", { halfLifeDays: Infinity, priorGames: 0, minGames: 3 })!;
    const shrunk = expectancy(hist, "A", "B", "2026-12-01", { halfLifeDays: Infinity, priorGames: 10, minGames: 3 })!;
    expect(shrunk.inputs.homeAttack).toBeLessThan(raw.inputs.homeAttack);
    expect(shrunk.inputs.homeAttack).toBeGreaterThan(1);
  });
  it("ignores matches after the prediction date and refuses thin data", () => {
    expect(expectancy(hist, "A", "B", "2025-01-01")).toBeNull();
    expect(expectancy(hist, "A", "Z", "2026-12-01")).toBeNull();
  });
});

describe("value", () => {
  it("overround and fair probabilities", () => {
    close(overround([2, 3.5, 4]), 1 / 2 + 1 / 3.5 + 1 / 4 - 1);
    close(fairProbs([2, 3.5, 4]).reduce((a, b) => a + b, 0), 1);
  });
  it("EV and Kelly", () => {
    close(ev(0.55, 2), 0.1);
    close(kelly(0.55, 2, 1), 0.1);
    expect(kelly(0.4, 2)).toBe(0);
  });
});
