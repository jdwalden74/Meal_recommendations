import { describe, expect, it, vi } from "vitest";
import type { ActivityWorkout, DailyActivity } from "@/lib/interfaces";
import type { Stat } from "@/lib/stats/types";

const mocks = vi.hoisted(() => ({ getRange: vi.fn() }));
vi.mock("@/lib/datalayer", () => ({
  ActivityData: function ActivityData() {
    return { getRange: mocks.getRange };
  },
}));

import { activitySource, computeActivityStats } from "@/lib/stats/activitySource";

const workout = (type: string, start = new Date(2026, 11, 1, 18), durationMinutes = 45): ActivityWorkout => ({ type, start, durationMinutes });

const day = (date: string, fields: Partial<DailyActivity> = {}): DailyActivity => ({
  userId: "user@example.com",
  date,
  source: "apple_health",
  steps: 0,
  activeCalories: 0,
  workouts: [],
  receivedAt: new Date(2026, 11, 31),
  ...fields,
});

const values = (stats: Stat[]) => Object.fromEntries(stats.map((stat) => [stat.id, stat.value]));

describe("computeActivityStats", () => {
  it("totals steps and active calories, finds the best step day and counts workouts by type, most first", () => {
    const stats = computeActivityStats([
      day("2026-12-01", { steps: 8000, activeCalories: 400.4, workouts: [workout("running")] }),
      day("2026-12-02", { steps: 12000, activeCalories: 600.3, workouts: [workout("strength"), workout("walking")] }),
      day("2026-12-03", { source: "app", workouts: [workout("strength", new Date(2026, 11, 3, 7))] }),
    ]);
    expect(values(stats)).toEqual({
      "activity.totalSteps": { kind: "number", value: 20000, unit: "steps" },
      "activity.bestStepsDay": { kind: "ranking", items: [{ label: "2026-12-02", value: 12000 }] },
      "activity.totalActiveCalories": { kind: "number", value: 1001, unit: "kcal" },
      "activity.workoutsByType": {
        kind: "ranking",
        items: [
          { label: "strength", value: 2 },
          { label: "running", value: 1 },
          { label: "walking", value: 1 },
        ],
      },
    });
    expect(stats.map((stat) => [stat.id, stat.sampleSize])).toEqual([
      ["activity.totalSteps", 2], // the in-app day measured no steps or calories
      ["activity.bestStepsDay", 2],
      ["activity.totalActiveCalories", 2],
      ["activity.workoutsByType", 4],
    ]);
    expect(stats.every((stat) => stat.sourceId === "activity")).toBe(true);
  });

  it("takes a day's highest steps and active calories across sources instead of adding them up", () => {
    const stats = computeActivityStats([
      day("2026-12-01", { steps: 9000, activeCalories: 300 }),
      day("2026-12-01", { source: "app", steps: 0, activeCalories: 0, workouts: [workout("strength")] }),
      day("2026-12-01", { steps: 7000, activeCalories: 500 }), // a second source that measured the same day
    ]);
    expect(values(stats)).toMatchObject({
      "activity.totalSteps": { value: 9000 },
      "activity.bestStepsDay": { items: [{ label: "2026-12-01", value: 9000 }] },
      "activity.totalActiveCalories": { value: 500 },
    });
    expect(stats.find((stat) => stat.id === "activity.totalSteps")?.sampleSize).toBe(1);
  });

  it("leaves out an in-app workout that overlaps another source's, keeping one that doesn't", () => {
    const watchLift = workout("traditionalStrengthTraining", new Date(2026, 11, 1, 18, 5), 50);
    const sameLift = workout("strength", new Date(2026, 11, 1, 18), 45);
    const laterLift = workout("strength", new Date(2026, 11, 1, 20), 30);
    const stats = computeActivityStats([
      day("2026-12-01", { workouts: [watchLift] }),
      day("2026-12-01", { source: "app", workouts: [sameLift, laterLift] }),
    ]);
    expect(values(stats)["activity.workoutsByType"]).toEqual({
      kind: "ranking",
      items: [
        { label: "traditionalStrengthTraining", value: 1 },
        { label: "strength", value: 1 },
      ],
    });
  });

  it.each([
    ["no records", [], []],
    ["only in-app workouts (no steps or calories)", [day("2026-12-01", { source: "app", workouts: [workout("strength")] })], ["activity.workoutsByType"]],
    ["steps but no workouts or calories", [day("2026-12-01", { steps: 500 })], ["activity.totalSteps", "activity.bestStepsDay"]],
  ])("leaves out stats with nothing to count: %s", (_label, records, ids) => {
    expect(computeActivityStats(records).map((stat) => stat.id)).toEqual(ids);
  });
});

describe("activitySource.load", () => {
  it("reads the user's activity records for the range", async () => {
    const records = [day("2026-12-01", { steps: 100 })];
    mocks.getRange.mockResolvedValueOnce(records);
    const ctx = { userId: "user@example.com", range: { from: "2026-12-01", to: "2026-12-31" } };
    await expect(activitySource.load(ctx)).resolves.toBe(records);
    expect(mocks.getRange).toHaveBeenCalledWith("user@example.com", "2026-12-01", "2026-12-31");
  });
});
