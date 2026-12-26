import type { SessionExercise, WeightUnit, WorkoutSet } from "@/lib/interfaces";
import { definedOnly } from "@/lib/workouts/prefill";
import { fromKg, toKg } from "@/lib/workouts/units";

// Changes to sets on the live logging screen (design §5.3). Each returns a new set or list.

export const DEFAULT_WEIGHT_UNIT: WeightUnit = "lb"; // James, 2026-12-12: decision 3
export const WEIGHT_STEP: Record<WeightUnit, number> = { kg: 2.5, lb: 5 };

/** The set's unit: the one it was entered in, else the default. */
export function unitOf(set: WorkoutSet): WeightUnit {
  return set.enteredUnit ?? DEFAULT_WEIGHT_UNIT;
}

/** The weight to show in the set's unit, or undefined when it has none. */
export function displayWeight(set: WorkoutSet): number | undefined {
  if (set.enteredWeight !== undefined) return set.enteredWeight;
  if (set.weightKg === undefined) return undefined;
  return Math.round(fromKg(set.weightKg, unitOf(set)) * 10) / 10;
}

/** The set with this weight, typed in the set's unit, stored as kg too; undefined clears it. */
export function withWeight(set: WorkoutSet, weight: number | undefined): WorkoutSet {
  if (weight === undefined) return definedOnly({ ...set, weightKg: undefined, enteredWeight: undefined });
  const unit = unitOf(set);
  return { ...set, enteredUnit: unit, enteredWeight: weight, weightKg: toKg(weight, unit) };
}

/** One weight step (2.5 kg or 5 lb) up or down, never below 0. */
export function stepWeight(set: WorkoutSet, direction: -1 | 1): WorkoutSet {
  const weight = (displayWeight(set) ?? 0) + direction * WEIGHT_STEP[unitOf(set)];
  return withWeight(set, Math.max(0, weight));
}

/** One rep up or down, never below 0. */
export function stepReps(set: WorkoutSet, direction: -1 | 1): WorkoutSet {
  return { ...set, reps: Math.max(0, (set.reps ?? 0) + direction) };
}

/** Ticks the set (recording when) or unticks it. */
export function toggleSet(set: WorkoutSet, now: Date): WorkoutSet {
  return set.completed
    ? definedOnly({ ...set, completed: false, completedAt: undefined })
    : { ...set, completed: true, completedAt: now };
}

/** A new set after the last one, with the same weight and reps, unticked. */
export function nextSet(sets: WorkoutSet[]): WorkoutSet {
  const last = sets.at(-1);
  if (!last) return { completed: false };
  const { weightKg, enteredUnit, enteredWeight, reps } = last;
  return definedOnly({ weightKg, enteredUnit, enteredWeight, reps, completed: false });
}

/** The exercises with one exercise's sets replaced. */
export function withSets(exercises: SessionExercise[], index: number, sets: WorkoutSet[]): SessionExercise[] {
  return exercises.map((exercise, i) => (i === index ? { ...exercise, sets } : exercise));
}
