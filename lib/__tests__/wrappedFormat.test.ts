import { describe, expect, it } from "vitest";
import type { StatValue } from "@/lib/stats/types";
import { describeChange, describeValue } from "@/lib/stats/wrappedFormat";

describe("describeValue", () => {
  it.each<[string, StatValue, string]>([
    ["a number with a unit", { kind: "number", value: 12345, unit: "steps" }, "12,345 steps"],
    ["a number without a unit", { kind: "number", value: 4.5 }, "4.5"],
    ["text", { kind: "text", value: "Chicken tikka" }, "Chicken tikka"],
    ["a list (shown item by item)", { kind: "ranking", items: [{ label: "Pasta", value: 3 }] }, ""],
  ])("%s → %j", (_label, value, expected) => {
    expect(describeValue(value)).toBe(expected);
  });
});

describe("describeChange", () => {
  it.each([
    [5, "days", "+5 days vs. previous period"],
    [-1200, "kcal", "−1,200 kcal vs. previous period"],
    [0.2, undefined, "+0.2 vs. previous period"],
    [0, "meals", "Same as the previous period"],
  ])("%d %s → %j", (change, unit, expected) => {
    expect(describeChange(change, unit)).toBe(expected);
  });
});
