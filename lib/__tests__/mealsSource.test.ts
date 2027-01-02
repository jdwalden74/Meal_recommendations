import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DayMeals, Meal, MealType } from "@/lib/interfaces";
import type { Stat, StatsContext } from "@/lib/stats/types";

const mocks = vi.hoisted(() => ({ getPlansInRange: vi.fn() }));
vi.mock("@/lib/datalayer", () => ({
  MealPlanData: function MealPlanData() {
    return { getPlansInRange: mocks.getPlansInRange };
  },
}));

import { computeMealStats, mealsSource } from "@/lib/stats/mealsSource";

const USER = "user@example.com";
const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };
const ctx = (caloricTarget?: number): StatsContext => ({ userId: USER, range: DECEMBER, caloricTarget });

// [calories, protein, carbs, fat]; no fiber or sodium, like most saved meals
const MACROS = {
  Oatmeal: [400, 20, 60, 10],
  "Chicken Salad": [600, 40, 30, 25],
  "Salmon Bowl": [1000, 50, 90, 40],
  Pasta: [900, 30, 120, 30],
  Apple: [100, 0, 25, 0],
};
/** A meal of `dish`, its name written as `writtenAs` (to check names match loosely). */
const meal = (type: MealType, dish: keyof typeof MACROS, writtenAs: string = dish): Meal => {
  const [calories, protein, carbs, fat] = MACROS[dish];
  return { id: `${type}-${dish}`, name: writtenAs, type, time: "", image: "", nutrition: { calories, protein, carbs, fat } };
};
const day = (date: string, ...meals: Meal[]): DayMeals => ({ date, status: "planned", meals });
const full = (date: string, lunch: keyof typeof MACROS, dinner: keyof typeof MACROS) =>
  day(date, meal("breakfast", "Oatmeal"), meal("lunch", lunch), meal("dinner", dinner));

// Full days (breakfast, lunch and dinner) on the 21st, 22nd, 25th and 26th: the longest run is 2.
const WEEK = [
  full("2026-12-21", "Chicken Salad", "Salmon Bowl"), // 2000 kcal
  day("2026-12-22", meal("breakfast", "Oatmeal", " oatmeal "), meal("lunch", "Chicken Salad", "Chicken  salad"), meal("dinner", "Pasta"), meal("snack", "Apple")), // 2000 kcal
  day("2026-12-23"), // nothing planned
  day("2026-12-24", meal("breakfast", "Oatmeal"), meal("lunch", "Chicken Salad")), // 1000 kcal, no dinner
  full("2026-12-25", "Pasta", "Salmon Bowl"), // 2300 kcal
  full("2026-12-26", "Chicken Salad", "Salmon Bowl"), // 2000 kcal
];

const values = (stats: Stat[]) => Object.fromEntries(stats.map((stat) => [stat.id, stat.value]));
const number = (value: number, unit: string) => ({ kind: "number", value, unit });

describe("computeMealStats on a fixture week", () => {
  it("counts every planned meal on the days with meals as eaten", () => {
    const stats = computeMealStats(WEEK, ctx(2000));

    expect(values(stats)).toEqual({
      "meals.daysEaten": number(5, "days"),
      "meals.mealsEaten": number(15, "meals"),
      "meals.longestFullStreak": number(2, "days"),
      "meals.avgCalories": number(1860, "kcal"), // 9300 / 5 days
      "meals.avgProtein": number(94, "g"),
      "meals.avgCarbs": number(191, "g"),
      "meals.avgFat": number(66, "g"),
      "meals.daysOnTarget": number(3, "days"), // 2000 ±10%: not 1000 or 2300
      "meals.distinctMeals": number(5, "meals"), // names match ignoring case and spacing
      "meals.newMeals": number(5, "meals"), // nothing loaded from the previous period
      "meals.topMeals": {
        kind: "ranking",
        items: [
          { label: "Oatmeal", value: 5 },
          { label: "Chicken Salad", value: 4 },
          { label: "Salmon Bowl", value: 3 },
          { label: "Pasta", value: 2 },
          { label: "Apple", value: 1 },
        ],
      },
      "meals.caloriesByMealType": {
        kind: "ranking",
        items: [
          { label: "dinner", value: 3900 },
          { label: "lunch", value: 3300 },
          { label: "breakfast", value: 2000 },
          { label: "snack", value: 100 },
        ],
      },
      "meals.snacks": number(1, "snacks"),
      "meals.highestProteinDay": { kind: "ranking", items: [{ label: "2026-12-21", value: 110 }] }, // ties with the 26th: first wins
      "meals.biggestMeal": { kind: "ranking", items: [{ label: "Salmon Bowl", value: 1000 }] },
      "meals.lightestWeek": { kind: "ranking", items: [{ label: "2026-12-20", value: 1860 }] }, // the only week
    });
    expect(stats.every((stat) => stat.sourceId === "meals" && stat.basis === "eaten")).toBe(true);
    expect(stats.find((stat) => stat.id === "meals.avgCalories")?.sampleSize).toBe(5);
  });

  it("finds the lightest week by average daily calories, so a short week isn't lightest for being short", () => {
    const stats = computeMealStats(
      [
        day("2026-12-12", meal("dinner", "Apple")), // Sat: the week of Dec 6 has one 100 kcal day
        day("2026-12-13", meal("dinner", "Salmon Bowl")), // the week of Dec 13: 1000 and 600 → 800 a day
        day("2026-12-14", meal("dinner", "Chicken Salad")),
      ],
      ctx()
    );
    expect(values(stats)["meals.lightestWeek"]).toEqual({ kind: "ranking", items: [{ label: "2026-12-06", value: 100 }] });
    expect(stats.find((stat) => stat.id === "meals.lightestWeek")?.sampleSize).toBe(2);
  });

  it("counts as new tried the meals not eaten in the previous period, and uses those days for nothing else", () => {
    const november = [day("2026-11-10", meal("breakfast", "Oatmeal", "OATMEAL")), day("2026-11-30", meal("dinner", "Pasta", " pasta"))];

    const stats = computeMealStats([...november, ...WEEK], ctx(2000));

    expect(values(stats)["meals.newMeals"]).toEqual(number(3, "meals")); // Chicken Salad, Salmon Bowl, Apple
    expect(values(stats)["meals.mealsEaten"]).toEqual(number(15, "meals"));
    expect(values(stats)["meals.daysEaten"]).toEqual(number(5, "days"));
  });

  it("leaves out skipped meals, as only past planned meals that weren't skipped were eaten", () => {
    const skipped = (m: Meal): Meal => ({ ...m, skipped: true, skippedAt: "2026-12-24T20:00:00.000Z" });
    const days = [
      day("2026-11-30", skipped(meal("lunch", "Chicken Salad"))), // skipped before: still new in December
      day("2026-12-01", meal("breakfast", "Oatmeal"), skipped(meal("dinner", "Salmon Bowl"))),
      day("2026-12-02", skipped(meal("dinner", "Pasta"))), // nothing eaten that day
      day("2026-12-03", meal("lunch", "Chicken Salad")),
    ];

    const stats = values(computeMealStats(days, ctx()));

    expect(stats["meals.daysEaten"]).toEqual(number(2, "days"));
    expect(stats["meals.mealsEaten"]).toEqual(number(2, "meals"));
    expect(stats["meals.avgCalories"]).toEqual(number(500, "kcal")); // (400 + 600) / 2
    expect(stats["meals.newMeals"]).toEqual(number(2, "meals"));
  });

  it("has no stats when every meal in the range was skipped", () => {
    expect(computeMealStats([day("2026-12-01", { ...meal("dinner", "Pasta"), skipped: true })], ctx())).toEqual([]);
  });

  it("has no stats when meals were eaten only in the previous period", () => {
    expect(computeMealStats([day("2026-11-30", meal("dinner", "Pasta"))], ctx(2000))).toEqual([]);
  });

  it("leaves out days on target when the user has no calorie target", () => {
    expect(computeMealStats(WEEK, ctx()).map((stat) => stat.id)).not.toContain("meals.daysOnTarget");
  });

  it("lists at most the top 5 meals", () => {
    const names = ["Apple", "Apple", "Pear", "Plum", "Kiwi", "Fig", "Date"]; // 6 different snacks
    const stats = computeMealStats([day("2026-12-01", ...names.map((name) => meal("snack", "Apple", name)))], ctx());
    expect(values(stats)["meals.topMeals"]).toMatchObject({ items: { length: 5, 0: { label: "Apple", value: 2 } } });
  });

  it.each([
    ["an empty range", []],
    ["days with nothing planned", [day("2026-12-01"), day("2026-12-02")]],
  ])("has no stats for %s", (_, days) => {
    expect(computeMealStats(days, ctx(2000))).toEqual([]);
  });
});

describe("mealsSource.load", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 29, 12)); // Tue Dec 29 2026
  });
  afterEach(() => vi.useRealTimers());

  it("loads the user's plans from the previous period of the same length and keeps the days before today, as only past meals count as eaten", async () => {
    const dates = (from: number, to: number, month = "12") =>
      Array.from({ length: to - from + 1 }, (_, i) => day(`2026-${month}-${String(from + i).padStart(2, "0")}`));
    mocks.getPlansInRange.mockResolvedValueOnce([
      { weekStartDate: "2026-10-25", days: [...dates(25, 31, "10")] },
      { weekStartDate: "2026-11-29", days: [...dates(29, 30, "11"), ...dates(1, 5)] },
      { weekStartDate: "2026-12-27", days: dates(27, 31) },
    ]);

    const days = await mealsSource.load(ctx());

    expect(mocks.getPlansInRange).toHaveBeenCalledWith(USER, "2026-10-31", "2026-12-31"); // December's 31 days before it
    expect(days.map((d) => d.date)).toEqual(["2026-10-31", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-27", "2026-12-28"]);
  });

  it("keeps one day per date when week plans overlap: the later-starting week's", async () => {
    const later = day("2026-12-02", meal("dinner", "Pasta"));
    mocks.getPlansInRange.mockResolvedValueOnce([
      { weekStartDate: "2026-11-29", days: [day("2026-12-01"), day("2026-12-02", meal("dinner", "Apple"))] },
      { weekStartDate: "2026-12-02", days: [later] },
    ]);
    expect(await mealsSource.load(ctx())).toEqual([day("2026-12-01"), later]);
  });

  it("keeps the whole range when it ended before today", async () => {
    mocks.getPlansInRange.mockResolvedValueOnce([{ weekStartDate: "2026-11-29", days: [day("2026-11-30"), day("2026-12-01")] }]);
    const days = await mealsSource.load({ userId: USER, range: { from: "2026-11-01", to: "2026-11-30" } });
    expect(days.map((d) => d.date)).toEqual(["2026-11-30"]);
  });
});
