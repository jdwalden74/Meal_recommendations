import { describe, expect, it } from "vitest";
import type { WorkoutSession, WorkoutSet } from "@/lib/interfaces";
import { exerciseProgress } from "@/lib/workouts/exerciseProgress";

const done = (weightKg: number | undefined, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
  weightKg,
  reps,
  completed: true,
  ...extra,
});

const session = (id: string, sets: WorkoutSet[], date = "2026-12-25"): WorkoutSession =>
  ({
    _id: id,
    date,
    exercises: [
      { exerciseSlug: "bench", exerciseName: "Bench Press", sets },
      { exerciseSlug: "dips", exerciseName: "Dips", sets: [done(200, 1)] },
    ],
  }) as unknown as WorkoutSession;

const pointOf = (sets: WorkoutSet[]) => exerciseProgress([session("s1", sets)], "bench")[0];

describe("exerciseProgress", () => {
  it("gives each session's date, best estimated 1RM, best set and volume for that exercise only", () => {
    expect(pointOf([done(80, 5), done(70, 8), done(85, 2)])).toEqual({
      sessionId: "s1",
      date: "2026-12-25",
      e1rmKg: 80 * (1 + 5 / 30), // 93.3 beats 85 × 2 (90.7) and 70 × 8 (88.7)
      bestSet: { weightKg: 85, reps: 2 },
      volumeKg: 80 * 5 + 70 * 8 + 85 * 2,
    });
  });

  it("keeps the sessions' order", () => {
    const sessions = [session("new", [done(90, 5)], "2026-12-26"), session("old", [done(80, 5)], "2026-12-19")];
    expect(exerciseProgress(sessions, "bench").map((point) => point.sessionId)).toEqual(["new", "old"]);
  });

  it.each([
    ["the most reps at the heaviest weight", [done(80, 3), done(80, 5), done(60, 12)], { weightKg: 80, reps: 5 }],
    ["the most reps when no set has weight", [done(undefined, 8), done(undefined, 12)], { weightKg: 0, reps: 12 }],
  ])("the best set is %s", (_, sets, bestSet) => {
    expect(pointOf(sets).bestSet).toEqual(bestSet);
  });

  it.each([
    ["only sets above 12 reps", [done(40, 15)]],
    ["only bodyweight sets", [done(undefined, 10)]],
  ])("has no estimated 1RM with %s", (_, sets) => {
    expect(pointOf(sets).e1rmKg).toBeNull();
  });

  it("leaves warm-ups and unticked sets out of every number", () => {
    const point = pointOf([done(60, 5), done(100, 5, { isWarmup: true }), done(110, 5, { completed: false })]);
    expect(point).toMatchObject({ e1rmKg: 70, bestSet: { weightKg: 60, reps: 5 }, volumeKg: 300 });
  });

  it("leaves out a session with no working set of the exercise", () => {
    expect(exerciseProgress([session("s1", [done(100, 5, { isWarmup: true })])], "bench")).toEqual([]);
  });
});
