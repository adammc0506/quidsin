import { describe, expect, it } from "vitest";
import { RuleError, cleanAnswers, cleanItems, isDay, placeSignups, rankDates } from "./listlogic";

describe("lists rules", () => {
  it("checks real dates", () => {
    expect(isDay("2027-02-28")).toBe(true);
    expect(isDay("2027-02-30")).toBe(false);
    expect(isDay("28/02/2027")).toBe(false);
  });

  it("cleans sign-up slots and places", () => {
    const items = cleanItems("signup", [{ label: " Tuesday  7pm ", capacity: "10" }, { label: "Bring a dish", capacity: "" }]);
    expect(items).toEqual([
      { label: "Tuesday 7pm", detail: "", capacity: 10, day: null },
      { label: "Bring a dish", detail: "", capacity: null, day: null },
    ]);
    expect(() => cleanItems("signup", [{ label: "A", capacity: 0 }])).toThrow(RuleError);
    expect(() => cleanItems("signup", [{ label: "A" }, { label: "a" }])).toThrow(/same name/);
    expect(() => cleanItems("signup", [])).toThrow(/at least one slot/);
  });

  it("gifts always have one place; dates are sorted and need a real day", () => {
    expect(cleanItems("gifts", [{ label: "Socks", detail: "£10", capacity: 5 }])[0].capacity).toBe(1);
    const d = cleanItems("dates", [{ day: "2027-01-09", label: "Evening" }, { day: "2027-01-02" }]);
    expect(d.map((x) => x.day)).toEqual(["2027-01-02", "2027-01-09"]);
    expect(() => cleanItems("dates", [{ day: "2027-13-01" }])).toThrow(/real date/);
    expect(() => cleanItems("dates", [{ day: "2027-01-02" }, { day: "2027-01-02" }])).toThrow(/twice/);
  });

  it("only accepts answers for real items with the right values", () => {
    const ids = new Set(["a", "b"]);
    expect([...cleanAnswers("dates", ids, [{ itemId: "a", value: 2 }, { itemId: "b", value: 1 }])]).toEqual([["a", 2], ["b", 1]]);
    expect(() => cleanAnswers("dates", ids, [{ itemId: "a", value: 3 }])).toThrow(RuleError);
    expect(() => cleanAnswers("gifts", ids, [{ itemId: "c", value: 3 }])).toThrow(/isn't on this list/);
    expect(() => cleanAnswers("signup", ids, [{ itemId: "a", value: 2 }])).toThrow(RuleError);
  });

  it("puts the first to join in and the rest on reserve", () => {
    const items = [{ id: "five", capacity: 2 }, { id: "dish", capacity: null }];
    const a = (personId: string, itemId: string) => ({ personId, itemId, value: 1 });
    const r = placeSignups(items, [a("ann", "five"), a("bob", "dish"), a("cat", "five"), a("dan", "five"), a("eve", "dish")]);
    expect(r.get("five")).toEqual({ in: ["ann", "cat"], reserve: ["dan"] });
    expect(r.get("dish")).toEqual({ in: ["bob", "eve"], reserve: [] });
  });

  it("ranks dates by yes, then maybe, then earliest", () => {
    const items = [{ id: "d1", day: "2027-01-01", label: "" }, { id: "d2", day: "2027-01-02", label: "" }, { id: "d3", day: "2027-01-03", label: "" }];
    const a = (personId: string, itemId: string, value: number) => ({ personId, itemId, value });
    expect(rankDates(items, [a("x", "d2", 2), a("y", "d3", 2), a("y", "d2", 1), a("z", "d3", 1), a("z", "d1", 1)])).toEqual(["d2", "d3", "d1"]);
    expect(rankDates(items, [])).toEqual(["d1", "d2", "d3"]);
  });
});
