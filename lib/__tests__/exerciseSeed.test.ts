import { describe, expect, it } from "vitest";
import { MUSCLE_GROUPS, SEED_ROWS, seedExerciseUpserts, toSeedExercise, type SeedRow } from "@/lib/workouts/exerciseSeed";

const row = (changes: Partial<SeedRow> = {}): SeedRow => ({
  id: "Barbell_Bench_Press_-_Medium_Grip",
  name: "Barbell Bench Press - Medium Grip",
  force: "push",
  equipment: "barbell",
  category: "strength",
  primaryMuscles: ["chest"],
  secondaryMuscles: ["shoulders", "triceps"],
  instructions: ["Lie back on a flat bench."],
  ...changes,
});

describe("the committed seed file", () => {
  it("has only strength-type rows, each with a unique id", () => {
    expect(SEED_ROWS.length).toBeGreaterThan(600);
    expect(new Set(SEED_ROWS.map((seed) => seed.category))).toEqual(
      new Set(["strength", "powerlifting", "olympic weightlifting"])
    );
    expect(new Set(SEED_ROWS.map((seed) => seed.id)).size).toBe(SEED_ROWS.length);
  });

  it("uses only muscle names the mapping knows", () => {
    const names = new Set(SEED_ROWS.flatMap((seed) => [...seed.primaryMuscles, ...seed.secondaryMuscles]));
    expect([...names].filter((name) => !(name in MUSCLE_GROUPS))).toEqual([]);
  });

  it("gives every seed exercise at least one main muscle group", () => {
    const withoutGroup = SEED_ROWS.map(toSeedExercise).filter((exercise) => exercise.primaryMuscles.length === 0);
    expect(withoutGroup.map((exercise) => exercise.slug)).toEqual([]);
  });
});

describe("toSeedExercise", () => {
  it("maps a row to a seed exercise with the id as its slug", () => {
    expect(toSeedExercise(row())).toEqual({
      slug: "Barbell_Bench_Press_-_Medium_Grip",
      name: "Barbell Bench Press - Medium Grip",
      kind: "weight_reps",
      primaryMuscles: ["chest"],
      secondaryMuscles: ["shoulders", "triceps"],
      equipment: "barbell",
      instructions: ["Lie back on a flat bench."],
      source: "seed",
    });
  });

  it.each([
    ["quadriceps", "quads"],
    ["abdominals", "abs"],
    ["lats", "back"],
    ["traps", "back"],
    ["abductors", "glutes"],
    ["adductors", "other"],
  ])("maps %s to %s", (muscle, group) => {
    expect(toSeedExercise(row({ primaryMuscles: [muscle] })).primaryMuscles).toEqual([group]);
  });

  it("lists each group once and drops helper groups that are already main groups", () => {
    const deadlift = toSeedExercise(
      row({ primaryMuscles: ["lower back", "middle back"], secondaryMuscles: ["lats", "glutes", "traps", "glutes"] })
    );
    expect(deadlift.primaryMuscles).toEqual(["back"]);
    expect(deadlift.secondaryMuscles).toEqual(["glutes"]);
  });

  it.each([
    ["equipment", { equipment: "dumbbell", force: "push" }, "weight_reps"],
    ["body only, moving", { equipment: "body only", force: "pull" }, "bodyweight_reps"],
    ["body only, static", { equipment: "body only", force: "static" }, "duration"],
    ["a static hold with weight", { equipment: "dumbbell", force: "static" }, "weight_reps"],
  ])("kind for %s", (_label, changes, kind) => {
    expect(toSeedExercise(row(changes)).kind).toBe(kind);
  });

  it("drops muscle names it doesn't know", () => {
    expect(toSeedExercise(row({ primaryMuscles: ["chest", "pinky toe"] })).primaryMuscles).toEqual(["chest"]);
  });

  it("leaves equipment out when the row has none", () => {
    expect(toSeedExercise(row({ equipment: null }))).not.toHaveProperty("equipment");
  });
});

describe("seedExerciseUpserts", () => {
  it("upserts each row by slug, only over seed rows", () => {
    expect(seedExerciseUpserts([row()])).toEqual([
      {
        updateOne: {
          filter: { slug: "Barbell_Bench_Press_-_Medium_Grip", source: "seed" },
          update: { $set: toSeedExercise(row()) },
          upsert: true,
        },
      },
    ]);
  });

  it("covers the whole seed file by default", () => {
    expect(seedExerciseUpserts()).toHaveLength(SEED_ROWS.length);
  });
});
