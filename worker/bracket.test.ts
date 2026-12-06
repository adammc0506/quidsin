import { describe, expect, it } from "vitest";
import { bracketSize, build, roundName, seedOrder, setWinner } from "./bracket";
import { points, table } from "./predlogic";

describe("knockout bracket", () => {
  it("sizes and seeds", () => {
    expect([2, 3, 5, 8, 9].map(bracketSize)).toEqual([2, 4, 8, 8, 16]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it("gives byes to the top seeds and moves them on", () => {
    const ms = build(["A", "B", "C", "D", "E"]); // 8-bracket, 3 byes
    const r1 = ms.filter((m) => m.round === 1);
    expect(r1.map((m) => [m.a, m.b])).toEqual([["A", null], ["D", "E"], ["B", null], ["C", null]]);
    expect(r1.filter((m) => m.winner).map((m) => m.winner)).toEqual(["A", "B", "C"]);
    const r2 = ms.filter((m) => m.round === 2);
    expect(r2.map((m) => [m.a, m.b])).toEqual([["A", null], ["B", "C"]]);
    expect(ms).toHaveLength(7);
  });

  it("never pairs two byes", () => {
    for (let n = 2; n <= 128; n++) {
      const r1 = build(Array.from({ length: n }, (_, i) => `P${i}`)).filter((m) => m.round === 1);
      expect(r1.every((m) => m.a || m.b), `n=${n}`).toBe(true);
    }
  });

  it("changing an earlier result clears what depended on it", () => {
    const ms = build(["A", "B", "C", "D"]);
    setWinner(ms, 1, 0, "A", 2, 1);
    setWinner(ms, 1, 1, "B", null, null);
    setWinner(ms, 2, 0, "A", null, null);
    expect(ms.find((m) => m.round === 2)!.winner).toBe("A");
    const changed = setWinner(ms, 1, 0, "D", 1, 2);
    const final = ms.find((m) => m.round === 2)!;
    expect([final.a, final.b, final.winner]).toEqual(["D", "B", null]);
    expect(changed).toHaveLength(2);
    expect(() => setWinner(ms, 1, 0, "Z", null, null)).toThrow();
    setWinner(ms, 1, 0, null, null, null);
    expect(final.a).toBeNull();
  });

  it("names rounds", () => {
    expect([1, 2, 3, 4].map((r) => roundName(r, 4))).toEqual(["Round 1", "Quarter-finals", "Semi-finals", "Final"]);
  });
});

describe("prediction scoring", () => {
  it("scores exact, result and miss", () => {
    expect(points({ home: 2, away: 1 }, { home: 2, away: 1 }, 3, 1)).toBe(3);
    expect(points({ home: 3, away: 0 }, { home: 2, away: 1 }, 3, 1)).toBe(1);
    expect(points({ home: 1, away: 1 }, { home: 0, away: 0 }, 3, 1)).toBe(1);
    expect(points({ home: 0, away: 1 }, { home: 2, away: 1 }, 3, 1)).toBe(0);
    expect(points({ home: 0, away: 1 }, { home: null, away: null }, 3, 1)).toBeNull();
  });
  it("ranks by points then exact scores", () => {
    const t = table(
      [{ id: "a", name: "Ann" }, { id: "b", name: "Bob" }, { id: "c", name: "Cat" }],
      [{ id: "m1", home_goals: 2, away_goals: 0 }, { id: "m2", home_goals: 1, away_goals: 1 }, { id: "m3", home_goals: null, away_goals: null }],
      [
        { playerId: "a", matchId: "m1", home: 1, away: 0 }, { playerId: "a", matchId: "m2", home: 0, away: 0 }, { playerId: "a", matchId: "m3", home: 5, away: 0 },
        { playerId: "b", matchId: "m1", home: 2, away: 0 },
      ],
      3, 1,
    );
    expect(t.map((r) => [r.name, r.points, r.exact, r.played])).toEqual([["Bob", 3, 1, 1], ["Ann", 2, 0, 2], ["Cat", 0, 0, 0]]);
  });
});
