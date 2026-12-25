import type { WorkoutSet } from "@/lib/interfaces";

/** Estimates get unreliable at high reps, so sets above this are left out (James, 2026-12-12). */
export const MAX_REPS_FOR_ESTIMATE = 12;

/**
 * Estimated one-rep max by Epley, `weight × (1 + reps / 30)`, and exactly the weight for a single.
 * null when there's nothing to estimate from (no reps, or more than MAX_REPS_FOR_ESTIMATE).
 */
export function estimateOneRepMax(weightKg: number, reps: number): number | null {
  if (reps < 1 || reps > MAX_REPS_FOR_ESTIMATE) return null;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

/** A ticked, non-warm-up set with a weight and reps: the only kind that counts toward stats and PRs. */
export function isWorkingSet(set: WorkoutSet): set is WorkoutSet & { weightKg: number; reps: number } {
  return set.completed && !set.isWarmup && set.weightKg !== undefined && set.reps !== undefined;
}
