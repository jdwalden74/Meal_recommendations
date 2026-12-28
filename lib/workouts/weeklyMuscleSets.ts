import type { Exercise, MuscleGroup, WorkoutSession, WorkoutSet } from "@/lib/interfaces";

const PRIMARY_MUSCLE_SHARE = 1;
const SECONDARY_MUSCLE_SHARE = 0.5;

type MuscleLibrary = Pick<Exercise, "slug" | "primaryMuscles" | "secondaryMuscles">[];

/**
 * Sets per muscle group over `sessions` (James, 2026-12-12): each ticked, non-warm-up set counts 1
 * for every main muscle of its exercise and ½ for every helper muscle. Exercises missing from
 * `exercises` are skipped; muscles with no sets are left out.
 */
export function weeklyMuscleSets(sessions: WorkoutSession[], exercises: MuscleLibrary): Partial<Record<MuscleGroup, number>> {
  return tallyByMuscle(sessions, exercises, (sets) => sets.length);
}

/**
 * Volume (weight × reps, kg) per muscle group over `sessions` (design §5.7), shared out like
 * weeklyMuscleSets: in full to every main muscle and half to every helper muscle.
 */
export function weeklyMuscleVolume(sessions: WorkoutSession[], exercises: MuscleLibrary): Partial<Record<MuscleGroup, number>> {
  return tallyByMuscle(sessions, exercises, volumeOf);
}

function volumeOf(sets: WorkoutSet[]): number {
  return sets.reduce((total, set) => total + (set.weightKg ?? 0) * (set.reps ?? 0), 0);
}

/** `amountOf` each exercise's ticked working sets, added to its muscles by their shares; zeros left out. */
function tallyByMuscle(
  sessions: WorkoutSession[],
  exercises: MuscleLibrary,
  amountOf: (sets: WorkoutSet[]) => number
): Partial<Record<MuscleGroup, number>> {
  const bySlug = new Map(exercises.map((exercise) => [exercise.slug, exercise]));
  const totals: Partial<Record<MuscleGroup, number>> = {};
  const add = (muscle: MuscleGroup, amount: number) => (totals[muscle] = (totals[muscle] ?? 0) + amount);

  for (const done of sessions.flatMap((session) => session.exercises)) {
    const exercise = bySlug.get(done.exerciseSlug);
    if (!exercise) continue;
    const amount = amountOf(done.sets.filter((set) => set.completed && !set.isWarmup));
    if (amount === 0) continue;
    exercise.primaryMuscles.forEach((muscle) => add(muscle, amount * PRIMARY_MUSCLE_SHARE));
    exercise.secondaryMuscles.forEach((muscle) => add(muscle, amount * SECONDARY_MUSCLE_SHARE));
  }
  return totals;
}
