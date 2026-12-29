import { describe, expect, it, vi } from "vitest";
import type { MealRating, MealType } from "@/lib/interfaces";
import type { Stat } from "@/lib/stats/types";

const mocks = vi.hoisted(() => ({ getRatingsInRange: vi.fn() }));
vi.mock("@/lib/datalayer", () => ({
  MealRatingData: function MealRatingData() {
    return { getRatingsInRange: mocks.getRatingsInRange };
  },
}));

import { computeRatingStats, ratingsSource } from "@/lib/stats/ratingsSource";

const rating = (mealName: string, stars: number, decemberDay: number, mealType?: MealType): MealRating => ({
  userId: "user@example.com",
  mealId: `${mealName}-${decemberDay}`,
  mealName,
  rating: stars,
  nutrition: { calories: 500, protein: 30, carbs: 40, fat: 20 },
  ...(mealType && { mealType }),
  ratedAt: new Date(2026, 11, decemberDay),
});

const MONTH = [
  rating("Chili", 5, 3, "dinner"),
  rating(" chili ", 4, 10, "dinner"), // the same meal, rated on another day
  rating("Pancakes", 5, 5, "breakfast"),
  rating("Salad", 5, 20, "lunch"),
  rating("Toast", 2, 7), // rated before ratings kept the meal type
  rating("Soup", 3, 8, "lunch"),
];

const values = (stats: Stat[]) => Object.fromEntries(stats.map((stat) => [stat.id, stat.value]));
const ids = (stats: Stat[]) => stats.map((stat) => stat.id);

describe("computeRatingStats on a fixture month", () => {
  it("counts, averages and ranks the ratings", () => {
    const stats = computeRatingStats(MONTH);

    expect(values(stats)).toEqual({
      "ratings.count": { kind: "number", value: 6, unit: "ratings" },
      "ratings.average": { kind: "number", value: 4, unit: "stars" }, // 24 / 6
      "ratings.distribution": {
        kind: "ranking",
        items: [
          { label: "5", value: 3 },
          { label: "4", value: 1 },
          { label: "3", value: 1 },
          { label: "2", value: 1 },
          { label: "1", value: 0 },
        ],
      },
      "ratings.favourite": { kind: "text", value: "Pancakes" }, // 5 stars; ties with Salad, rated first
      "ratings.hiddenGem": { kind: "text", value: "Salad" }, // the latest meal rated 5 stars just once
      "ratings.averageByMealType": {
        kind: "ranking",
        items: [
          { label: "breakfast", value: 5 },
          { label: "dinner", value: 4.5 },
          { label: "lunch", value: 4 },
        ],
      },
    });
    expect(stats.find((stat) => stat.id === "ratings.averageByMealType")?.sampleSize).toBe(5); // Toast has no type
    expect(stats.every((stat) => stat.sourceId === "ratings")).toBe(true);
  });

  it("breaks a tie for favourite by how often the meal was rated", () => {
    const stats = computeRatingStats([rating("Pie", 5, 1), rating("Stew", 5, 2), rating("stew", 5, 9)]);
    expect(values(stats)["ratings.favourite"]).toEqual({ kind: "text", value: "Stew" });
    expect(stats.find((stat) => stat.id === "ratings.favourite")?.sampleSize).toBe(2);
  });

  it("averages a meal over all its ratings before picking the favourite", () => {
    const stats = computeRatingStats([rating("Chili", 5, 1), rating("Chili", 2, 2), rating("Soup", 4, 3)]);
    expect(values(stats)["ratings.favourite"]).toEqual({ kind: "text", value: "Soup" }); // 4 beats Chili's 3.5
  });

  it("leaves out the hidden gem and the by-meal average when nothing fits them", () => {
    const stats = computeRatingStats([rating("Toast", 5, 1), rating("toast", 5, 2), rating("Soup", 4, 3)]);
    expect(ids(stats)).toEqual(["ratings.count", "ratings.average", "ratings.distribution", "ratings.favourite"]);
  });

  it("has no stats without ratings", () => {
    expect(computeRatingStats([])).toEqual([]);
  });
});

describe("ratingsSource.load", () => {
  it("loads the user's ratings in the range", async () => {
    mocks.getRatingsInRange.mockResolvedValueOnce(MONTH);
    const ctx = { userId: "user@example.com", range: { from: "2026-12-01", to: "2026-12-31" } };

    expect(await ratingsSource.load(ctx)).toBe(MONTH);
    expect(mocks.getRatingsInRange).toHaveBeenCalledWith("user@example.com", "2026-12-01", "2026-12-31");
  });
});
