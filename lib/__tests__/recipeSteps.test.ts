import { describe, expect, it } from "vitest";
import { formatTimer, normalizeSteps } from "@/lib/recipeSteps";

describe("normalizeSteps", () => {
  it.each([
    ["old plain-text steps", ["Boil water", "Add pasta"], [{ text: "Boil water" }, { text: "Add pasta" }]],
    [
      "structured steps, unchanged",
      [{ text: "Simmer", timerSeconds: 600, timerLabel: "Sauce" }],
      [{ text: "Simmer", timerSeconds: 600, timerLabel: "Sauce" }],
    ],
    ["a mix of both", ["Chop", { text: "Bake", timerSeconds: 1500 }], [{ text: "Chop" }, { text: "Bake", timerSeconds: 1500 }]],
    ["no steps", [], []],
  ])("reads %s", (_label, stored, expected) => {
    expect(normalizeSteps(stored)).toEqual(expected);
  });
});

describe("formatTimer", () => {
  it.each([
    [5, "0:05"],
    [90, "1:30"],
    [600, "10:00"],
    [3600, "1:00:00"],
    [3725, "1:02:05"],
    [21600, "6:00:00"],
  ])("%i seconds → %s", (seconds, expected) => {
    expect(formatTimer(seconds)).toBe(expected);
  });
});
