import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Exercise, WorkoutSession, WorkoutSet } from "@/lib/interfaces";
import type { Stat } from "@/lib/stats/types";

const mocks = vi.hoisted(() => ({ getSessionsInRange: vi.fn(), getExercisesBySlugs: vi.fn() }));
vi.mock("@/lib/datalayer", () => ({
  WorkoutSessionData: function WorkoutSessionData() {
    return { getSessionsInRange: mocks.getSessionsInRange };
  },
  ExerciseData: function ExerciseData() {
    return { getExercisesBySlugs: mocks.getExercisesBySlugs };
  },
}));

import { computeWorkoutStats, workoutsSource, type WorkoutRecord } from "@/lib/stats/workoutsSource";

const ctx = { userId: "user@example.com", range: { from: "2026-12-01", to: "2026-12-31" } };
const BENCH = { slug: "bench", primaryMuscles: ["chest"], secondaryMuscles: ["triceps"] } as Exercise;
const SQUAT = { slug: "squat", primaryMuscles: ["quads"], secondaryMuscles: ["glutes"] } as Exercise;

const lift = (weightKg: number, reps: number, fields: Partial<WorkoutSet> = {}): WorkoutSet => ({ weightKg, reps, completed: true, ...fields });
const done = (exerciseSlug: string, sets: WorkoutSet[], exerciseName = exerciseSlug === "bench" ? "Bench Press" : "Squat") => ({
  exerciseSlug,
  exerciseName,
  sets,
});
/** A session on a December day that lasted `minutes` (unfinished when 0). */
const session = (decemberDay: number, minutes: number, exercises: WorkoutSession["exercises"]): WorkoutSession => {
  const startedAt = new Date(2026, 11, decemberDay, 18);
  return {
    userId: "user@example.com",
    name: "Workout",
    date: `2026-12-${String(decemberDay).padStart(2, "0")}`,
    startedAt,
    ...(minutes > 0 && { finishedAt: new Date(startedAt.getTime() + minutes * 60_000) }),
    exercises,
  };
};
const record = (workout: WorkoutSession): WorkoutRecord => ({
  session: workout,
  exercises: [BENCH, SQUAT].filter((exercise) => workout.exercises.some((d) => d.exerciseSlug === exercise.slug)),
});

// Newest first, the order load gets them in, so first vs. last has to be worked out.
const MONTH = [
  session(1, 45, [done("bench", [lift(40, 10, { isWarmup: true }), lift(100, 5), lift(100, 5)])]), // bench e1RM 116.7
  session(3, 60, [done("squat", [lift(140, 5), lift(150, 3, { completed: false })])]), // squat e1RM 163.3
  session(8, 50, [done("bench", [lift(105, 5)]), done("squat", [lift(140, 5)])]),
  session(22, 55, [done("bench", [lift(110, 3)], "Bench Press (barbell)"), done("squat", [lift(150, 5)])]), // 121, 175
  session(29, 0, [done("bench", [lift(200, 5)])]), // still in progress
]
  .map(record)
  .reverse();

const values = (stats: Stat[]) => Object.fromEntries(stats.map((stat) => [stat.id, stat.value]));

describe("computeWorkoutStats on a fixture month", () => {
  it("counts finished sessions and their ticked working sets only", () => {
    expect(values(computeWorkoutStats(MONTH, ctx))).toEqual({
      "workouts.sessions": { kind: "number", value: 4, unit: "workouts" },
      "workouts.totalMinutes": { kind: "number", value: 210, unit: "min" },
      "workouts.totalVolume": { kind: "number", value: 4005, unit: "kg" }, // no warm-up, unticked or unfinished sets
      "workouts.topExercises": {
        kind: "ranking",
        items: [
          { label: "Bench Press (barbell)", value: 3 }, // named as last logged; ties keep first-trained order
          { label: "Squat", value: 3 },
        ],
      },
      "workouts.prs": {
        kind: "ranking",
        items: [
          { label: "Squat", value: 11.7 }, // 175 − 163.3: the unticked 150 × 3 doesn't count as the first
          { label: "Bench Press (barbell)", value: 4.3 }, // last session (121) vs. first (116.7), not the best
        ],
      },
      "workouts.setsByMuscle": {
        kind: "ranking",
        items: [
          { label: "chest", value: 4 },
          { label: "quads", value: 3 },
          { label: "triceps", value: 2 },
          { label: "glutes", value: 1.5 },
        ],
      },
      "workouts.weeklySeries": {
        kind: "series",
        points: [
          { date: "2026-11-29", value: 2 },
          { date: "2026-12-06", value: 1 },
          { date: "2026-12-13", value: 0 },
          { date: "2026-12-20", value: 1 },
          { date: "2026-12-27", value: 0 }, // the in-progress workout doesn't count
        ],
      },
      "workouts.longestStreak": { kind: "number", value: 2, unit: "weeks" },
    });
  });

  it("doesn't count an exercise toward top exercises in a session where none of its sets was done", () => {
    const skippedBench = [record(session(1, 30, [done("bench", [lift(100, 5, { completed: false })]), done("squat", [lift(150, 5)])]))];
    expect(values(computeWorkoutStats(skippedBench, ctx))["workouts.topExercises"]).toEqual({
      kind: "ranking",
      items: [{ label: "Squat", value: 1 }],
    });
  });

  it("lists at most the top 5 exercises", () => {
    const six = ["a", "b", "c", "d", "e", "f"].map((slug) => done(slug, [lift(20, 10)], slug.toUpperCase()));
    const stats = computeWorkoutStats([record(session(1, 30, six))], ctx);
    expect(values(stats)["workouts.topExercises"]).toMatchObject({ items: { length: 5 } });
  });

  it("leaves out the 1RM gains when no exercise gained over two or more sessions", () => {
    const flat = [
      session(1, 30, [done("bench", [lift(100, 5)]), done("squat", [lift(150, 5)])]),
      session(8, 30, [done("bench", [lift(100, 5)])]),
    ].map(record);
    expect(computeWorkoutStats(flat, ctx).map((stat) => stat.id)).not.toContain("workouts.prs"); // flat bench, one squat
  });

  it.each([
    ["no sessions", []],
    ["only a workout in progress", [record(session(29, 0, [done("bench", [lift(100, 5)])]))]],
  ])("has no stats with %s", (_, records) => {
    expect(computeWorkoutStats(records, ctx)).toEqual([]);
  });
});

describe("workoutsSource.load", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads the user's sessions in the range, each with its exercises' muscles", async () => {
    const bench = session(1, 45, [done("bench", [lift(100, 5)])]);
    const both = session(3, 60, [done("squat", [lift(140, 5)]), done("bench", [lift(100, 5)])]);
    mocks.getSessionsInRange.mockResolvedValueOnce([bench, both]);
    mocks.getExercisesBySlugs.mockResolvedValueOnce([BENCH, SQUAT]);

    const records = await workoutsSource.load(ctx);

    expect(mocks.getSessionsInRange).toHaveBeenCalledWith("user@example.com", "2026-12-01", "2026-12-31");
    expect(mocks.getExercisesBySlugs).toHaveBeenCalledWith("user@example.com", ["bench", "squat"]);
    expect(records).toEqual([
      { session: bench, exercises: [BENCH] },
      { session: both, exercises: [BENCH, SQUAT] },
    ]);
  });

  it("skips the exercise lookup when there are no sessions", async () => {
    mocks.getSessionsInRange.mockResolvedValueOnce([]);
    expect(await workoutsSource.load(ctx)).toEqual([]);
    expect(mocks.getExercisesBySlugs).not.toHaveBeenCalled();
  });
});
