import { describe, expect, it } from "vitest";
import { activeDays, recentActivityRange } from "@/lib/activity/dailyActivity";
import type { ActivitySource, ActivityWorkout, DailyActivity } from "@/lib/interfaces";

const workout = (start: string, durationMinutes: number): ActivityWorkout => ({
  type: "strength",
  start: new Date(start),
  durationMinutes,
});

const record = (
  date: string,
  source: ActivitySource,
  steps: number,
  activeCalories: number,
  workouts: ActivityWorkout[] = []
): DailyActivity => ({ userId: "user@example.com", date, source, steps, activeCalories, workouts, receivedAt: new Date(0) });

describe("activeDays", () => {
  it("merges each date's sources: highest steps and calories, watch workouts plus non-overlapping in-app ones", () => {
    const watch = workout("2026-12-16T18:05:00Z", 45);
    const separateInApp = workout("2026-12-16T07:00:00Z", 30);
    const days = activeDays([
      record("2026-12-16", "apple_health", 9000, 300, [watch]),
      record("2026-12-16", "app", 0, 0, [workout("2026-12-16T18:00:00Z", 50), separateInApp]),
    ]);
    expect(days).toEqual([{ date: "2026-12-16", steps: 9000, activeCalories: 300, workouts: [watch, separateInApp] }]);
  });

  it("keeps a workout to the day it was recorded on", () => {
    const days = activeDays([
      record("2026-12-15", "apple_health", 100, 0, [workout("2026-12-15T23:30:00Z", 60)]),
      record("2026-12-16", "app", 0, 0, [workout("2026-12-16T00:00:00Z", 30)]),
    ]);
    expect(days.map((day) => day.workouts.length)).toEqual([1, 1]);
  });

  it("drops days with nothing recorded and sorts the rest oldest first", () => {
    const days = activeDays([
      record("2026-12-16", "app", 0, 0, [workout("2026-12-16T18:00:00Z", 50)]),
      record("2026-12-15", "apple_health", 0, 0),
      record("2026-12-14", "apple_health", 0, 250),
    ]);
    expect(days.map((day) => day.date)).toEqual(["2026-12-14", "2026-12-16"]);
  });
});

describe("recentActivityRange", () => {
  it.each([
    ["midday", "2026-12-16T12:00:00Z", "2026-12-14", "2026-12-16"],
    ["across a month and year end", "2027-01-01T00:30:00Z", "2026-12-30", "2027-01-01"],
  ])("covers today and the 2 days before it (%s, UTC)", (_label, now, from, to) => {
    expect(recentActivityRange(new Date(now))).toEqual({ from, to });
  });
});
