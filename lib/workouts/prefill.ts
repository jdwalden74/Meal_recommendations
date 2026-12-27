import type { TemplateExercise, WorkoutSession, WorkoutSet } from "@/lib/interfaces";

/** The sets of this exercise that were ticked in `session` ("what was done last time"), or none. */
export function completedSets(session: WorkoutSession | null, exerciseSlug: string): WorkoutSet[] {
  const done = session?.exercises.find((exercise) => exercise.exerciseSlug === exerciseSlug);
  return done?.sets.filter((set) => set.completed) ?? [];
}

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
  const lastSets = completedSets(lastSession, exercise.exerciseSlug);
  const targetReps = targetRepsLowerBound(exercise.targetReps);

  return Array.from({ length: exercise.targetSets }, (_, index) => {
    const last = lastSets[index];
    return last ? carryOver(last) : definedOnly({ reps: targetReps, completed: false });
  });
}

/** A set done last time, as this time's unticked starting point. */
export function carryOver(last: WorkoutSet): WorkoutSet {
  // What was lifted carries over; how that set went (tick, time, RPE, notes) does not.
  const { weightKg, enteredUnit, enteredWeight, reps, durationSeconds, isWarmup } = last;
  return definedOnly({ weightKg, enteredUnit, enteredWeight, reps, durationSeconds, isWarmup, completed: false });
}

/** The set without its undefined fields, which MongoDB would otherwise store as null. */
export function definedOnly(set: WorkoutSet): WorkoutSet {
  return Object.fromEntries(Object.entries(set).filter(([, value]) => value !== undefined)) as WorkoutSet;
}
