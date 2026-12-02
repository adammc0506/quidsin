import { describe, expect, it } from "vitest";
import { fractional, parseOdds } from "./odds";

describe("odds formats", () => {
  it("converts common prices", () => {
    expect(fractional(2)).toBe("Evens");
    expect(fractional(3.5)).toBe("5/2");
    expect(fractional(1.5)).toBe("1/2");
    expect(fractional(1.91)).toBe("10/11");
    expect(fractional(2.5)).toBe("6/4");
    expect(fractional(11)).toBe("10/1");
    expect(fractional(251)).toBe("250/1");
    expect(fractional(1)).toBe("–");
  });
  it("reads typed odds in either format", () => {
    expect(parseOdds("5/2")).toBe(3.5);
    expect(parseOdds("Evens")).toBe(2);
    expect(parseOdds("1.91")).toBe(1.91);
    expect(parseOdds("0.5")).toBeNull();
    expect(parseOdds("abc")).toBeNull();
  });
});
