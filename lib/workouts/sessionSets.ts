import type { Exercise, SessionExercise, WeightUnit, WorkoutSet } from "@/lib/interfaces";
import { carryOver, definedOnly } from "@/lib/workouts/prefill";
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

/** A stored kg weight as whole pounds (the default unit), e.g. "1058 lb". */
export function describeWeight(weightKg: number): string {
  return `${Math.round(fromKg(weightKg, DEFAULT_WEIGHT_UNIT))} ${DEFAULT_WEIGHT_UNIT}`;
}

/** A set as text, e.g. "135 lb × 8" or "12 reps" without weight; "–" when there's no set. */
export function describeSet(set: WorkoutSet | undefined): string {
  if (!set) return "–";
  const weight = displayWeight(set);
  return weight === undefined ? `${set.reps ?? 0} reps` : `${weight} ${unitOf(set)} × ${set.reps ?? 0}`;
}

/** The set with this weight (never below 0), in the set's unit and as kg; undefined clears it. */
export function withWeight(set: WorkoutSet, weight: number | undefined): WorkoutSet {
  if (weight === undefined) return definedOnly({ ...set, weightKg: undefined, enteredWeight: undefined });
  const unit = unitOf(set);
  const entered = Math.max(0, weight);
  return { ...set, enteredUnit: unit, enteredWeight: entered, weightKg: toKg(entered, unit) };
}

/** One weight step (2.5 kg or 5 lb) up or down, never below 0. */
export function stepWeight(set: WorkoutSet, direction: -1 | 1): WorkoutSet {
  return withWeight(set, (displayWeight(set) ?? 0) + direction * WEIGHT_STEP[unitOf(set)]);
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

/**
 * The exercises with this library exercise added at the end, its sets prefilled from what was done
 * last time (`lastSets`), else one empty set to fill in.
 */
export function withExercise(exercises: SessionExercise[], exercise: Exercise, lastSets: WorkoutSet[]): SessionExercise[] {
  const sets = lastSets.length > 0 ? lastSets.map(carryOver) : [{ completed: false }];
  return [...exercises, { exerciseSlug: exercise.slug, exerciseName: exercise.name, sets }];
}

/** The exercises without the one at `index`. */
export function withoutExercise(exercises: SessionExercise[], index: number): SessionExercise[] {
  return exercises.filter((_, i) => i !== index);
}
