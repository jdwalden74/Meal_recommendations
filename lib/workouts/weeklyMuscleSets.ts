import type { Exercise, MuscleGroup, WorkoutSession } from "@/lib/interfaces";

const PRIMARY_MUSCLE_SHARE = 1;
const SECONDARY_MUSCLE_SHARE = 0.5;

/**
 * Sets per muscle group over `sessions` (James, 2026-12-12): each ticked, non-warm-up set counts 1
 * for every main muscle of its exercise and ½ for every helper muscle. Exercises missing from
 * `exercises` are skipped; muscles with no sets are left out.
 */
export function weeklyMuscleSets(
  sessions: WorkoutSession[],
  exercises: Pick<Exercise, "slug" | "primaryMuscles" | "secondaryMuscles">[]
): Partial<Record<MuscleGroup, number>> {
  const bySlug = new Map(exercises.map((exercise) => [exercise.slug, exercise]));
  const totals: Partial<Record<MuscleGroup, number>> = {};
  const add = (muscle: MuscleGroup, amount: number) => (totals[muscle] = (totals[muscle] ?? 0) + amount);

  for (const done of sessions.flatMap((session) => session.exercises)) {
    const exercise = bySlug.get(done.exerciseSlug);
    if (!exercise) continue;
    const sets = done.sets.filter((set) => set.completed && !set.isWarmup).length;
    if (sets === 0) continue;
    exercise.primaryMuscles.forEach((muscle) => add(muscle, sets * PRIMARY_MUSCLE_SHARE));
    exercise.secondaryMuscles.forEach((muscle) => add(muscle, sets * SECONDARY_MUSCLE_SHARE));
  }
  return totals;
}
