import { describe, expect, it } from "vitest";
import type { SessionExercise, WorkoutSession, WorkoutSet } from "@/lib/interfaces";
import { estimateOneRepMax } from "@/lib/workouts/oneRepMax";
import { findPersonalRecords } from "@/lib/workouts/personalRecords";
import { prefillSets } from "@/lib/workouts/prefill";
import { fromKg, KG_PER_LB, toKg } from "@/lib/workouts/units";
import { weeklyMuscleSets, weeklyMuscleVolume } from "@/lib/workouts/weeklyMuscleSets";

// ─── Fixtures ──────────────────────────────────────────────────────────────────

const done = (weightKg: number, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
  weightKg,
  reps,
  completed: true,
  ...extra,
});

const session = (exercises: Record<string, WorkoutSet[]>, date = "2026-12-25"): WorkoutSession => ({
  userId: "alice@example.com",
  name: "Workout",
  date,
  startedAt: new Date(`${date}T18:00:00Z`),
  exercises: Object.entries(exercises).map(
    ([exerciseSlug, sets]): SessionExercise => ({ exerciseSlug, exerciseName: exerciseSlug, sets })
  ),
});

// ─── Units ─────────────────────────────────────────────────────────────────────

describe("toKg / fromKg", () => {
  it("uses the exact international pound", () => {
    expect(KG_PER_LB).toBe(0.45359237);
    expect(toKg(135, "lb")).toBeCloseTo(61.23497, 5);
    expect(fromKg(100, "lb")).toBeCloseTo(220.46226, 5);
  });

  it("leaves kg unchanged", () => {
    expect(toKg(62.5, "kg")).toBe(62.5);
    expect(fromKg(62.5, "kg")).toBe(62.5);
  });

  it.each([0, 45, 135, 225, 317.5])("round-trips %j lb", (pounds) => {
    expect(fromKg(toKg(pounds, "lb"), "lb")).toBeCloseTo(pounds, 9);
  });
});

// ─── Estimated 1RM ─────────────────────────────────────────────────────────────

describe("estimateOneRepMax (Epley)", () => {
  it.each([
    ["a single is the weight itself", 100, 1, 100],
    ["5 reps", 100, 5, 100 * (1 + 5 / 30)],
    ["10 reps", 60, 10, 80],
    ["12 reps, the most that counts", 60, 12, 84],
  ])("%s", (_label, weightKg, reps, expected) => {
    expect(estimateOneRepMax(weightKg, reps)).toBeCloseTo(expected, 9);
  });

  it.each([0, 13, 20])("has no estimate for %j reps", (reps) => {
    expect(estimateOneRepMax(100, reps)).toBeNull();
  });
});

// ─── Prefill ───────────────────────────────────────────────────────────────────

describe("prefillSets", () => {
  const bench = { exerciseSlug: "bench", targetSets: 3, targetReps: "8-12" };

  it("starts each set as the same set number from last time, unticked, without RPE, notes or time", () => {
    const last = session({
      bench: [
        done(61.235, 8, { enteredUnit: "lb", enteredWeight: 135, rpe: 8, notes: "easy", completedAt: new Date() }),
        done(61.235, 7, { enteredUnit: "lb", enteredWeight: 135 }),
        done(56.699, 9, { enteredUnit: "lb", enteredWeight: 125 }),
      ],
    });

    expect(prefillSets(last, bench)).toEqual([
      { weightKg: 61.235, enteredUnit: "lb", enteredWeight: 135, reps: 8, completed: false },
      { weightKg: 61.235, enteredUnit: "lb", enteredWeight: 135, reps: 7, completed: false },
      { weightKg: 56.699, enteredUnit: "lb", enteredWeight: 125, reps: 9, completed: false },
    ]);
  });

  it("skips sets that weren't ticked last time and keeps warm-ups as warm-ups", () => {
    const last = session({ bench: [done(40, 10, { isWarmup: true }), done(70, 5, { completed: false }), done(60, 8)] });

    expect(prefillSets(last, { ...bench, targetSets: 2 })).toEqual([
      { weightKg: 40, reps: 10, isWarmup: true, completed: false },
      { weightKg: 60, reps: 8, completed: false },
    ]);
  });

  it("leaves out fields it has no value for, so none is stored as null", () => {
    const last = session({ bench: [done(60, 8)] });

    expect(prefillSets(last, { exerciseSlug: "bench", targetSets: 2 })).toStrictEqual([
      { weightKg: 60, reps: 8, completed: false },
      { completed: false },
    ]);
  });

  it("fills sets beyond last time's with the target reps' lower bound and no weight", () => {
    const last = session({ bench: [done(60, 8)] });

    expect(prefillSets(last, bench)).toEqual([
      { weightKg: 60, reps: 8, completed: false },
      { reps: 8, completed: false },
      { reps: 8, completed: false },
    ]);
  });

  it.each([
    ["no last session", null],
    ["a last session without this exercise", session({ squat: [done(100, 5)] })],
  ])("uses the target reps with %s", (_label, last) => {
    expect(prefillSets(last, { ...bench, targetSets: 2, targetReps: "10" })).toEqual([
      { reps: 10, completed: false },
      { reps: 10, completed: false },
    ]);
  });

  it("leaves reps empty when the template has no number to go on", () => {
    expect(prefillSets(null, { exerciseSlug: "plank", targetSets: 1, targetReps: "to failure" })).toEqual([
      { completed: false },
    ]);
    expect(prefillSets(null, { exerciseSlug: "plank", targetSets: 1 })).toEqual([{ completed: false }]);
  });
});

// ─── Weekly sets per muscle group ──────────────────────────────────────────────

describe("weeklyMuscleSets", () => {
  const library = [
    { slug: "bench", primaryMuscles: ["chest" as const], secondaryMuscles: ["triceps" as const, "shoulders" as const] },
    { slug: "dips", primaryMuscles: ["triceps" as const], secondaryMuscles: ["chest" as const] },
  ];

  it("counts 1 per main muscle and ½ per helper muscle for each working set, across sessions", () => {
    const week = [
      session({ bench: [done(60, 8), done(60, 8), done(60, 8)] }, "2026-12-21"),
      session({ dips: [done(0, 10), done(0, 10)] }, "2026-12-23"),
    ];

    expect(weeklyMuscleSets(week, library)).toEqual({ chest: 3 + 1, triceps: 1.5 + 2, shoulders: 1.5 });
  });

  it("leaves out warm-ups, unticked sets and exercises missing from the library", () => {
    const week = [
      session({
        bench: [done(40, 10, { isWarmup: true }), done(60, 8, { completed: false }), done(60, 8)],
        mystery_lift: [done(50, 5)],
      }),
    ];

    expect(weeklyMuscleSets(week, library)).toEqual({ chest: 1, triceps: 0.5, shoulders: 0.5 });
  });

  it("is empty for a week with no working sets", () => {
    expect(weeklyMuscleSets([], library)).toEqual({});
    expect(weeklyMuscleSets([session({ bench: [done(60, 8, { completed: false })] })], library)).toEqual({});
  });
});

describe("weeklyMuscleVolume", () => {
  const library = [
    { slug: "bench", primaryMuscles: ["chest" as const], secondaryMuscles: ["triceps" as const] },
    { slug: "dips", primaryMuscles: ["triceps" as const], secondaryMuscles: ["chest" as const] },
  ];

  it("adds weight × reps in full to each main muscle and half to each helper muscle, across sessions", () => {
    const week = [
      session({ bench: [done(60, 8), done(60, 5)] }, "2026-12-21"), // 780 kg
      session({ dips: [done(20, 10)] }, "2026-12-23"), // 200 kg
    ];

    expect(weeklyMuscleVolume(week, library)).toEqual({ chest: 780 + 100, triceps: 390 + 200 });
  });

  it("leaves out warm-ups, unticked sets, unknown exercises and bodyweight-only exercises", () => {
    const week = [
      session({
        bench: [done(40, 10, { isWarmup: true }), done(100, 5, { completed: false }), done(50, 10)],
        dips: [{ reps: 12, completed: true }],
        mystery_lift: [done(50, 5)],
      }),
    ];

    expect(weeklyMuscleVolume(week, library)).toEqual({ chest: 500, triceps: 250 });
  });
});

// ─── Personal records ──────────────────────────────────────────────────────────

describe("findPersonalRecords", () => {
  const history = [session({ bench: [done(80, 5), done(70, 8)] }, "2026-12-18")];

  it("finds a heavier weight, a better estimated 1RM and more reps at a weight lifted before", () => {
    const today = session({ bench: [done(85, 3), done(70, 10)] });

    expect(findPersonalRecords(today, history)).toEqual([
      { exerciseSlug: "bench", kind: "heaviest_weight", weightKg: 85, reps: 3 },
      { exerciseSlug: "bench", kind: "best_e1rm", weightKg: 85, reps: 3, e1rmKg: 85 * (1 + 3 / 30) },
      { exerciseSlug: "bench", kind: "most_reps", weightKg: 70, reps: 10 },
    ]);
  });

  it("finds nothing when today only matches the past", () => {
    expect(findPersonalRecords(session({ bench: [done(80, 5), done(70, 8)] }), history)).toEqual([]);
  });

  it("ignores more reps at a weight never lifted before (a heavier weight is its own PR)", () => {
    expect(findPersonalRecords(session({ bench: [done(50, 20)] }), history)).toEqual([]);
  });

  it("only counts working sets, today and in the past", () => {
    const pastWithWarmup = [session({ bench: [done(100, 1, { isWarmup: true }), done(80, 5)] }, "2026-12-18")];
    const today = session({ bench: [done(90, 1), done(120, 1, { completed: false }), done(130, 1, { isWarmup: true })] });

    expect(findPersonalRecords(today, pastWithWarmup).map((record) => record.kind)).toEqual(["heaviest_weight"]);
  });

  it("has no estimated-1RM PR from sets over 12 reps", () => {
    const highReps = [session({ bench: [done(40, 15)] }, "2026-12-18")];

    expect(findPersonalRecords(session({ bench: [done(40, 20)] }), highReps)).toEqual([
      { exerciseSlug: "bench", kind: "most_reps", weightKg: 40, reps: 20 },
    ]);
  });

  it("has no estimated-1RM PR when no earlier set had an estimate (all over 12 reps)", () => {
    const highReps = [session({ bench: [done(100, 15)] }, "2026-12-18")];

    expect(findPersonalRecords(session({ bench: [done(20, 5)] }), highReps)).toEqual([]);
  });

  it("counts more bodyweight reps (no weight) as a reps PR, and nothing else", () => {
    const bodyweight = (reps: number): WorkoutSet => ({ reps, completed: true });
    const pastPullUps = [session({ pull_up: [bodyweight(8), bodyweight(6)] }, "2026-12-18")];

    expect(findPersonalRecords(session({ pull_up: [bodyweight(15)] }), pastPullUps)).toEqual([
      { exerciseSlug: "pull_up", kind: "most_reps", weightKg: 0, reps: 15 },
    ]);
  });

  it("ignores ticked sets with 0 reps, such as a failed attempt", () => {
    expect(findPersonalRecords(session({ bench: [done(200, 0)] }), history)).toEqual([]);
  });

  it("sets no PRs for an exercise with no history", () => {
    expect(findPersonalRecords(session({ squat: [done(100, 5)] }), history)).toEqual([]);
  });
});
