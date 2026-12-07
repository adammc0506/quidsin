import { describe, expect, it } from "vitest";
import { closingFor, closingSummary, gradeLeg, gradePick, type Game, type Pick } from "./data";

const game = (home: string, away: string, hg: number | null, ag: number | null) => ({ date: "2026-12-06", home, away, hg, ag }) as Game;
const games = new Map([["E0", [game("A", "B", 2, 1), game("C", "D", 0, 0), game("E", "F", null, null)]]]);
const leg = (home: string, away: string, label: string, odds = 2) => ({ league: "E0", date: "2026-12-06", home, away, label, odds, p: 0.5 });

describe("grading", () => {
  it("grades each market", () => {
    expect(gradeLeg(leg("A", "B", "Home"), games.get("E0"))).toBe("won");
    expect(gradeLeg(leg("A", "B", "Over 2.5"), games.get("E0"))).toBe("won");
    expect(gradeLeg(leg("A", "B", "Draw"), games.get("E0"))).toBe("lost");
    expect(gradeLeg(leg("C", "D", "Under 2.5"), games.get("E0"))).toBe("won");
    expect(gradeLeg(leg("C", "D", "Away"), games.get("E0"))).toBe("lost");
  });
  it("waits for results, then flags games that never got one", () => {
    expect(gradeLeg(leg("E", "F", "Home"), games.get("E0"), "2026-12-07")).toBe("pending");
    expect(gradeLeg(leg("E", "F", "Home"), games.get("E0"), "2026-12-10")).toBe("missing");
  });
  it("accas need every leg and pay at combined odds", () => {
    const win: Pick = { id: "1", savedAt: "", stake: 2, legs: [leg("A", "B", "Home", 2), leg("C", "D", "Under 2.5", 1.5)] };
    expect(gradePick(win, games)).toMatchObject({ status: "won", odds: 3, profit: 4 });
    const lose: Pick = { ...win, legs: [...win.legs, leg("E", "F", "Home")] };
    expect(gradePick(lose, games, "2026-12-07").status).toBe("pending");
    const bust: Pick = { ...win, legs: [leg("A", "B", "Away"), leg("E", "F", "Home")] };
    expect(gradePick(bust, games, "2026-12-07")).toMatchObject({ status: "lost", profit: -2 });
  });
  it("compares each price taken with the closing price", () => {
    const gs = new Map([["E0", [{ ...game("A", "B", 2, 1), closeH: 1.8, closeUnder: 2.2 } as Game]]]);
    expect(closingFor(leg("A", "B", "Home", 2), gs.get("E0"))).toBe(1.8);
    expect(closingFor(leg("A", "B", "Draw", 3), gs.get("E0"))).toBeNull();
    const picks: Pick[] = [
      { id: "1", savedAt: "", stake: 1, legs: [leg("A", "B", "Home", 2)] },
      { id: "2", savedAt: "", stake: 1, legs: [leg("A", "B", "Home", 2), leg("A", "B", "Under 2.5", 2)] },
    ];
    const sum = closingSummary(picks, gs);
    expect(sum.n).toBe(2); // the repeated leg counts once
    expect(sum.beat).toBe(1);
    expect(sum.avg).toBeCloseTo((2 / 1.8 - 1 + 2 / 2.2 - 1) / 2, 9);
  });
});
