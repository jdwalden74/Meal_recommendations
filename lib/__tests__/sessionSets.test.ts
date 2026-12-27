import { describe, expect, it } from "vitest";
import type { Exercise, WorkoutSet } from "@/lib/interfaces";
import {
  displayWeight,
  nextSet,
  stepReps,
  stepWeight,
  toggleSet,
  withExercise,
  withoutExercise,
  withSets,
  withWeight,
} from "@/lib/workouts/sessionSets";
import { KG_PER_LB } from "@/lib/workouts/units";

const lb135: WorkoutSet = { weightKg: 135 * KG_PER_LB, enteredUnit: "lb", enteredWeight: 135, reps: 8, completed: false };
const NOW = new Date("2026-12-26T18:05:00Z");

describe("displayWeight", () => {
  it.each<[string, WorkoutSet, number | undefined]>([
    ["the weight as typed", lb135, 135],
    ["a kg-only weight in the default unit (lb), to 0.1", { weightKg: 60, completed: false }, 132.3],
    ["a kg-only weight in kg when entered in kg", { weightKg: 60, enteredUnit: "kg", completed: false }, 60],
    ["nothing for a set with no weight", { reps: 8, completed: false }, undefined],
  ])("shows %s", (_label, set, expected) => {
    expect(displayWeight(set)).toBe(expected);
  });
});

describe("withWeight", () => {
  it("stores the typed weight in its unit and in kg", () => {
    expect(withWeight({ completed: false }, 100)).toEqual({
      enteredUnit: "lb",
      enteredWeight: 100,
      weightKg: 100 * KG_PER_LB,
      completed: false,
    });
  });

  it("never stores a negative weight (a typed minus sign)", () => {
    expect(withWeight({ completed: false }, -5)).toMatchObject({ enteredWeight: 0, weightKg: 0 });
  });

  it("clears the weight, leaving no undefined fields", () => {
    expect(withWeight(lb135, undefined)).toStrictEqual({ enteredUnit: "lb", reps: 8, completed: false });
  });
});

describe("stepWeight", () => {
  it.each<[string, WorkoutSet, -1 | 1, number]>([
    ["+5 lb", lb135, 1, 140],
    ["-5 lb", lb135, -1, 130],
    ["+2.5 kg", { weightKg: 60, enteredUnit: "kg", enteredWeight: 60, completed: false }, 1, 62.5],
    ["from no weight", { completed: false }, 1, 5],
    ["never below 0", { enteredUnit: "kg", enteredWeight: 1, weightKg: 1, completed: false }, -1, 0],
  ])("%s", (_label, set, direction, expected) => {
    const stepped = stepWeight(set, direction);
    expect(stepped.enteredWeight).toBe(expected);
    expect(stepped.weightKg).toBeCloseTo(stepped.enteredUnit === "lb" ? expected * KG_PER_LB : expected);
  });
});

describe("stepReps", () => {
  it.each<[string, WorkoutSet, -1 | 1, number]>([
    ["+1", lb135, 1, 9],
    ["-1", lb135, -1, 7],
    ["from no reps", { completed: false }, 1, 1],
    ["never below 0", { reps: 0, completed: false }, -1, 0],
  ])("%s", (_label, set, direction, expected) => {
    expect(stepReps(set, direction).reps).toBe(expected);
  });
});

describe("toggleSet", () => {
  it("ticks the set with the time", () => {
    expect(toggleSet(lb135, NOW)).toEqual({ ...lb135, completed: true, completedAt: NOW });
  });

  it("unticks a ticked set and drops its time", () => {
    expect(toggleSet({ ...lb135, completed: true, completedAt: NOW }, NOW)).toStrictEqual(lb135);
  });
});

describe("nextSet", () => {
  it("copies the last set's weight and reps, unticked, without its RPE, notes or time", () => {
    const last = { ...lb135, completed: true, completedAt: NOW, rpe: 8, notes: "easy" };
    expect(nextSet([{ completed: false }, last])).toStrictEqual(lb135);
  });

  it("is an empty unticked set when there are no sets", () => {
    expect(nextSet([])).toStrictEqual({ completed: false });
  });
});

describe("withSets", () => {
  it("replaces only that exercise's sets", () => {
    const bench = { exerciseSlug: "bench", exerciseName: "Bench", sets: [lb135] };
    const squat = { exerciseSlug: "squat", exerciseName: "Squat", sets: [] };
    expect(withSets([bench, squat], 1, [lb135])).toEqual([bench, { ...squat, sets: [lb135] }]);
  });
});

describe("adding and removing exercises", () => {
  const bench = { exerciseSlug: "bench", exerciseName: "Bench", sets: [lb135] };
  const squat = { exerciseSlug: "squat", exerciseName: "Squat", sets: [] };

  const row = { slug: "dips", name: "Dips" } as Exercise;

  it("adds a library exercise at the end with one empty set when it has no history", () => {
    expect(withExercise([bench], row, [])).toEqual([bench, { exerciseSlug: "dips", exerciseName: "Dips", sets: [{ completed: false }] }]);
  });

  it("adds it with last time's sets as unticked starting points", () => {
    const last = { weightKg: 10, enteredUnit: "kg" as const, enteredWeight: 10, reps: 12, rpe: 8, completed: true, completedAt: new Date() };

    expect(withExercise([], row, [last, last])[0].sets).toEqual([
      { weightKg: 10, enteredUnit: "kg", enteredWeight: 10, reps: 12, completed: false },
      { weightKg: 10, enteredUnit: "kg", enteredWeight: 10, reps: 12, completed: false },
    ]);
  });

  it.each([
    [0, [squat]],
    [1, [bench]],
  ])("removes only the exercise at %i", (index, left) => {
    expect(withoutExercise([bench, squat], index)).toEqual(left);
  });
});
