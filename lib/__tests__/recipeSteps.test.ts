import { describe, expect, it } from "vitest";
import { findDurations, formatTimer, normalizeSteps, toTimerSeconds } from "@/lib/recipeSteps";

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

describe("toTimerSeconds", () => {
  it.each([
    [0, 0, undefined],
    [1, 30, 90],
    [0, 90, 90],
    [10, 0, 600],
    [0, 4.6, 5],
    [-1, 30, undefined],
  ])("%s min %s sec → %s", (minutes, seconds, expected) => {
    expect(toTimerSeconds(minutes, seconds)).toBe(expected);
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

describe("findDurations", () => {
  it.each([
    ["Simmer 10 minutes", [600]],
    ["Rest 5 min, then slice", [300]],
    ["Sear 45 seconds per side", [45]],
    ["Let it rest for a 10-minute break", [600]],
    ["Bake 25–30 min", [1500]],
    ["Bake 25-30 minutes", [1500]],
    ["Roast 1 to 2 hours", [3600]],
    ["Braise 1 hour", [3600]],
    ["Proof 1.5 hrs", [5400]],
    ["Slow-cook 1 hour 15 minutes", [4500]],
    ["Cook 2h and 30 mins", [9000]],
    ["Boil 10 minutes, then simmer 1 hour", [600, 3600]],
    ["Bake between 25 and 30 minutes", [1500]],
    ["Chill 1/2 hour", [1800]],
    ["Simmer 1 1/2 hours", [5400]],
    ["Cook 2 1/2 minutes", [150]],
    ["Simmer for .5 hours", [1800]],
    ["Roast 1 1/2 to 2 hours", [5400]],
    ["Slow-cook 1 hour, 15 minutes", [4500]],
    ["Bake at 350°F until golden", []],
    ["Chop 2 onions into 1 cm pieces", []],
    ["Stir for 2 seconds", []],
    ["Marinate 24 hours", []],
  ])("%s → %j", (text, expected) => {
    expect(findDurations(text)).toEqual(expected);
  });
});
