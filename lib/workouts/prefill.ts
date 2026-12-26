import type { TemplateExercise, WorkoutSession, WorkoutSet } from "@/lib/interfaces";

/** The first whole number in a target like "8-12" or "10", or undefined when there is none. */
function targetRepsLowerBound(targetReps: string | undefined): number | undefined {
  const match = targetReps?.match(/\d+/);
  return match ? Number(match[0]) : undefined;
}

/**
 * The template exercise's sets, ready to tick (design §5.3): set n starts as set n of what was
 * done last time (the ticked sets of `lastSession` for this exercise); without one, the target
 * reps' lower bound and no weight.
 */
export function prefillSets(lastSession: WorkoutSession | null, exercise: TemplateExercise): WorkoutSet[] {
  const lastSets =
    lastSession?.exercises
      .find((done) => done.exerciseSlug === exercise.exerciseSlug)
      ?.sets.filter((set) => set.completed) ?? [];
  const targetReps = targetRepsLowerBound(exercise.targetReps);

  return Array.from({ length: exercise.targetSets }, (_, index) => {
    const last = lastSets[index];
    if (!last) return definedOnly({ reps: targetReps, completed: false });
    // What was lifted carries over; how that set went (tick, time, RPE, notes) does not.
    const { weightKg, enteredUnit, enteredWeight, reps, durationSeconds, isWarmup } = last;
    return definedOnly({ weightKg, enteredUnit, enteredWeight, reps, durationSeconds, isWarmup, completed: false });
  });
}

/** The set without its undefined fields, which MongoDB would otherwise store as null. */
export function definedOnly(set: WorkoutSet): WorkoutSet {
  return Object.fromEntries(Object.entries(set).filter(([, value]) => value !== undefined)) as WorkoutSet;
}
