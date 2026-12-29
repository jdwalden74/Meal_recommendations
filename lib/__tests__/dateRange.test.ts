import { describe, expect, it } from "vitest";
import { isInRange, rangeBounds } from "@/lib/stats/dateRange";

const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };

describe("rangeBounds", () => {
  it("runs from the start of the first day to the start of the day after the last", () => {
    expect(rangeBounds(DECEMBER)).toEqual({ start: new Date(2026, 11, 1), end: new Date(2027, 0, 1) });
  });
});

describe("isInRange", () => {
  it.each([
    ["the first moment of the first day", new Date(2026, 11, 1), true],
    ["the last moment of the last day", new Date(2026, 11, 31, 23, 59, 59, 999), true],
    ["just before the range", new Date(2026, 10, 30, 23, 59, 59, 999), false],
    ["the start of the day after", new Date(2027, 0, 1), false],
    ["no time at all", undefined, false],
  ])("%s → %s", (_, time, expected) => {
    expect(isInRange(time, DECEMBER)).toBe(expected);
  });
});
