import { describe, expect, it } from "vitest";
import type { WorkoutSession } from "../interfaces";
import { appActivityFor } from "../workouts/appActivity";

const session = (startedAt: string, finishedAt?: string): WorkoutSession => ({
  userId: "alice@example.com",
  name: "Push day",
  date: "2026-12-25",
  startedAt: new Date(startedAt),
  finishedAt: finishedAt ? new Date(finishedAt) : undefined,
  exercises: [],
});

describe("appActivityFor", () => {
  it("turns a finished session into one strength workout with its start and whole minutes, and no steps or calories", () => {
    expect(appActivityFor([session("2026-12-25T18:00:00Z", "2026-12-25T18:52:29Z")])).toEqual({
      steps: 0,
      activeCalories: 0,
      workouts: [{ type: "strength", start: new Date("2026-12-25T18:00:00Z"), durationMinutes: 52 }],
    });
  });

  it("lists every finished session that day, oldest first, leaving out one still in progress", () => {
    const evening = session("2026-12-25T18:00:00Z", "2026-12-25T19:00:00Z");
    const morning = session("2026-12-25T07:00:00Z", "2026-12-25T07:30:00Z");
    const inProgress = session("2026-12-25T21:00:00Z");
    const { workouts } = appActivityFor([evening, inProgress, morning]);
    expect(workouts.map((workout) => [workout.start, workout.durationMinutes])).toEqual([
      [morning.startedAt, 30],
      [evening.startedAt, 60],
    ]);
  });

  it("has no workouts when no session that day is finished", () => {
    expect(appActivityFor([]).workouts).toEqual([]);
  });
});
