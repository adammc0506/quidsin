import { describe, expect, it } from "vitest";
import { gradeLeg, gradePick, type Game, type Pick } from "./data";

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
});
