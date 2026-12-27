import type { SessionExercise, WorkoutSet } from "@/lib/interfaces";
import { DEFAULT_REST_SECONDS } from "@/lib/workouts/templateDraft";

const MS_PER_SECOND = 1000;

const doneCount = (sets: WorkoutSet[]) => sets.filter((set) => set.completed).length;

/**
 * When the rest after this change ends (design §5.3), or null when it ticked no new set. The end
 * time is stored rather than a countdown, so the timer stays right while the phone sleeps.
 */
export function restEndsAt(exercise: SessionExercise, newSets: WorkoutSet[], now: number): number | null {
  if (doneCount(newSets) <= doneCount(exercise.sets)) return null;
  return now + (exercise.restSeconds ?? DEFAULT_REST_SECONDS) * MS_PER_SECOND;
}

/** Whole seconds of rest left, never below 0. */
export function restSecondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / MS_PER_SECOND));
}
