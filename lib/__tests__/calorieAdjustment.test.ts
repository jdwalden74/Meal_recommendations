import { describe, expect, it } from "vitest";
import { activityCalorieSetting, adjustedCalorieTarget } from "@/lib/activity/calorieAdjustment";

describe("adjustedCalorieTarget", () => {
  it.each([
    ["adds the share of active calories", 2000, 400, { share: 50, cap: 500 }, 2200],
    ["rounds the added calories", 2000, 333, { share: 50, cap: 500 }, 2167],
    ["stops at the cap", 2000, 1600, { share: 50, cap: 500 }, 2500],
    ["adds exactly the cap when the share reaches it", 2000, 1000, { share: 50, cap: 500 }, 2500],
    ["adds everything at a 100% share under the cap", 1800, 300, { share: 100, cap: 2000 }, 2100],
    ["leaves the target alone with no activity", 2000, 0, { share: 50, cap: 500 }, 2000],
  ])("%s", (_label, target, activeCalories, setting, expected) => {
    expect(adjustedCalorieTarget(target, activeCalories, setting)).toBe(expected);
  });
});

describe("activityCalorieSetting", () => {
  it("defaults to showing activity, 50% and 500 kcal", () => {
    expect(activityCalorieSetting(null)).toEqual({ mode: "show", share: 50, cap: 500 });
    expect(activityCalorieSetting({})).toEqual({ mode: "show", share: 50, cap: 500 });
  });

  it("uses the user's choices", () => {
    expect(
      activityCalorieSetting({ activityCalories: "adjust", activityCalorieShare: 30, activityCalorieCap: 250 })
    ).toEqual({ mode: "adjust", share: 30, cap: 250 });
  });
});
