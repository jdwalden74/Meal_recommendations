import type { AnyBulkWriteOperation } from "mongodb";
import type { Exercise, ExerciseKind, MuscleGroup } from "@/lib/interfaces";
import seedRows from "@/lib/workouts/seed/free-exercise-db.json";

// The seed exercise library: free-exercise-db (https://github.com/yuhonas/free-exercise-db), public
// domain under the Unlicense (seed/free-exercise-db.LICENSE). seed/free-exercise-db.json keeps its
// strength, powerlifting and olympic-weightlifting rows, without images (James, 2026-12-12: decision 2).

/** One row of seed/free-exercise-db.json, as free-exercise-db names its fields. */
export interface SeedRow {
  id: string;
  name: string;
  force: string | null;
  equipment: string | null;
  category: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
}

export const SEED_ROWS: SeedRow[] = seedRows;

/** free-exercise-db's muscle names (its schema.json enum) → the app's 12 groups (design §3). */
export const MUSCLE_GROUPS: Record<string, MuscleGroup> = {
  abdominals: "abs",
  abductors: "glutes", // outer hip: glute medius and minimus
  adductors: "other", // inner thigh: none of the 12 groups
  biceps: "biceps",
  calves: "calves",
  chest: "chest",
  forearms: "forearms",
  glutes: "glutes",
  hamstrings: "hamstrings",
  lats: "back",
  "lower back": "back",
  "middle back": "back",
  neck: "other",
  quadriceps: "quads",
  shoulders: "shoulders",
  traps: "back",
  triceps: "triceps",
};

/** The groups for these muscle names, each once; names missing from MUSCLE_GROUPS are dropped. */
function toGroups(muscles: string[]): MuscleGroup[] {
  return [...new Set(muscles.flatMap((muscle) => MUSCLE_GROUPS[muscle] ?? []))];
}

/** Bodyweight exercises are counted in reps, or held for time when their force is "static" (a plank). */
function kindOf(row: SeedRow): ExerciseKind {
  if (row.equipment !== "body only") return "weight_reps";
  return row.force === "static" ? "duration" : "bodyweight_reps";
}

export function toSeedExercise(row: SeedRow): Exercise {
  const primaryMuscles = toGroups(row.primaryMuscles);
  return {
    slug: row.id,
    name: row.name,
    kind: kindOf(row),
    primaryMuscles,
    // A helper muscle that maps to a main muscle's group would be counted twice.
    secondaryMuscles: toGroups(row.secondaryMuscles).filter((muscle) => !primaryMuscles.includes(muscle)),
    ...(row.equipment !== null && { equipment: row.equipment }),
    instructions: row.instructions,
    source: "seed",
  };
}

/**
 * Upserts of every seed exercise by slug, for `bulkWrite`. Re-running them updates rows in place
 * and never duplicates; the `source: "seed"` filter means a user's own exercise is never overwritten.
 */
export function seedExerciseUpserts(rows: SeedRow[] = SEED_ROWS): AnyBulkWriteOperation<Exercise>[] {
  return rows.map((row) => ({
    updateOne: { filter: { slug: row.id, source: "seed" }, update: { $set: toSeedExercise(row) }, upsert: true },
  }));
}
