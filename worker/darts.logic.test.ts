import { describe, expect, it } from "vitest";
import { checkoutRoute, judge, replay, validVisit } from "./darts.logic";

const sum = (route: string[]) => route.reduce((t, d) => t + (d === "Bull" ? 50 : d === "25" ? 25 : d.startsWith("T") ? 3 * +d.slice(1) : d.startsWith("D") ? 2 * +d.slice(1) : +d), 0);

describe("darts rules", () => {
  it("knows impossible visits", () => {
    expect([180, 171, 0, 26].every(validVisit)).toBe(true);
    expect([179, 163, 181, -1, 2.5].some(validVisit)).toBe(false);
  });

  it("busts on going under, leaving 1, or a finish that can't end on a double", () => {
    expect(judge(40, 40, true)).toBe("out");
    expect(judge(40, 41, true)).toBe("bust");
    expect(judge(40, 39, true)).toBe("bust");
    expect(judge(169, 169, true)).toBe("bust");
    expect(judge(170, 170, true)).toBe("out");
    expect(judge(40, 39, false)).toBe("ok");
    expect(judge(501, 180, true)).toBe("ok");
  });

  it("finds checkout routes that add up and end on a double", () => {
    expect(checkoutRoute(170, true)).toEqual(["T20", "T20", "Bull"]);
    expect(checkoutRoute(40, true)).toEqual(["D20"]);
    // A single sets up the double rather than a treble of the same value.
    expect(checkoutRoute(35, true)).toEqual(["3", "D16"]);
    expect(checkoutRoute(52, true)).toEqual(["12", "D20"]);
    expect(checkoutRoute(100, true)).toEqual(["T20", "D20"]);
    expect(checkoutRoute(169, true)).toBeNull();
    for (let r = 2; r <= 170; r++) {
      const route = checkoutRoute(r, true);
      if (!route) continue;
      expect(sum(route), `route for ${r}`).toBe(r);
      const last = route.at(-1)!;
      expect(last === "Bull" || last.startsWith("D"), `ends on a double for ${r}`).toBe(true);
    }
    expect([...Array(169).keys()].map((i) => i + 2).filter((r) => !checkoutRoute(r, true))).toEqual([159, 162, 163, 165, 166, 168, 169]);
  });

  it("plays legs, rotates the starter and finds the winner", () => {
    const rules = { start: 101, doubleOut: true, legsToWin: 2 };
    const v = (playerId: string, score: number, bust = false, darts = 3) => ({ playerId, score, darts, bust });
    let r = replay(rules, ["a", "b"], [v("a", 60), v("b", 100, true), v("a", 41, true)]);
    expect(r.stats.map((s) => s.remaining)).toEqual([41, 101]);
    expect(r.toThrow).toBe("b");
    r = replay(rules, ["a", "b"], [v("a", 60), v("b", 60), v("a", 41, false, 2)]);
    expect(r.stats[0].legs).toBe(1);
    expect(r.leg).toBe(2);
    expect(r.toThrow).toBe("b"); // b starts leg 2
    expect(r.stats.map((s) => s.remaining)).toEqual([101, 101]);
    expect(r.stats[0].bestCheckout).toBe(41);
    expect(r.stats[0].average).toBe(Math.round((101 / 5) * 300) / 100);
    r = replay(rules, ["a", "b"], [v("a", 60), v("b", 60), v("a", 41, false, 2), v("b", 1), v("a", 101, false, 3)]);
    expect(r.winner).toBe("a");
    expect(r.toThrow).toBeNull();
  });
});
