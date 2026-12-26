import type { TemplateExercise } from "@/lib/interfaces";

// The template builder's working copy: each exercise carries its name for display, which the
// template itself doesn't store (it keeps only the slug).

export type DraftExercise = TemplateExercise & { exerciseName: string };

export const DEFAULT_TARGET_SETS = 3;
export const DEFAULT_TARGET_REPS = "8-12";
export const DEFAULT_REST_SECONDS = 120;

/** Adds an exercise at the end with the usual targets (3 × 8-12, 2 min rest). */
export function addDraftExercise(
  exercises: DraftExercise[],
  exercise: { slug: string; name: string }
): DraftExercise[] {
  return [
    ...exercises,
    {
      exerciseSlug: exercise.slug,
      exerciseName: exercise.name,
      targetSets: DEFAULT_TARGET_SETS,
      targetReps: DEFAULT_TARGET_REPS,
      restSeconds: DEFAULT_REST_SECONDS,
    },
  ];
}

/** Swaps the exercise at `index` with its neighbour above (-1) or below (+1); at either end, no change. */
export function moveDraftExercise(exercises: DraftExercise[], index: number, offset: -1 | 1): DraftExercise[] {
  const target = index + offset;
  if (target < 0 || target >= exercises.length) return exercises;
  const moved = [...exercises];
  [moved[index], moved[target]] = [moved[target], moved[index]];
  return moved;
}

/** The body for POST/PUT /api/workouts/templates: names dropped, blank reps left out. */
export function toTemplateBody(name: string, exercises: DraftExercise[]) {
  return {
    name,
    exercises: exercises.map(({ exerciseSlug, targetSets, targetReps, restSeconds, notes }) => {
      const reps = targetReps?.trim();
      return {
        exerciseSlug,
        targetSets,
        ...(reps ? { targetReps: reps } : {}),
        ...(restSeconds !== undefined && { restSeconds }),
        ...(notes !== undefined && { notes }),
      };
    }),
  };
}

/** The draft for a saved template; a slug with no exercise found keeps the slug as its name. */
export function toDraftExercises(exercises: TemplateExercise[], names: Map<string, string>): DraftExercise[] {
  return exercises.map((exercise) => ({
    ...exercise,
    exerciseName: names.get(exercise.exerciseSlug) ?? exercise.exerciseSlug,
  }));
}
