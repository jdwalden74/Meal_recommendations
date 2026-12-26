import { describe, expect, it } from "vitest";
import {
  addDraftExercise,
  moveDraftExercise,
  toDraftExercises,
  toTemplateBody,
  type DraftExercise,
} from "@/lib/workouts/templateDraft";

const draft = (slug: string, changes: Partial<DraftExercise> = {}): DraftExercise => ({
  exerciseSlug: slug,
  exerciseName: slug.toUpperCase(),
  targetSets: 3,
  ...changes,
});
const slugs = (exercises: DraftExercise[]) => exercises.map((exercise) => exercise.exerciseSlug);

describe("addDraftExercise", () => {
  it("adds the exercise at the end with 3 × 8-12 and 2 min rest", () => {
    const added = addDraftExercise([draft("squat")], { slug: "Barbell_Curl", name: "Barbell Curl" });
    expect(added).toEqual([
      draft("squat"),
      { exerciseSlug: "Barbell_Curl", exerciseName: "Barbell Curl", targetSets: 3, targetReps: "8-12", restSeconds: 120 },
    ]);
  });
});

describe("moveDraftExercise", () => {
  const list = [draft("a"), draft("b"), draft("c")];

  it.each([
    ["up from the middle", 1, -1, ["b", "a", "c"]],
    ["down from the middle", 1, 1, ["a", "c", "b"]],
    ["up from the top: no change", 0, -1, ["a", "b", "c"]],
    ["down from the bottom: no change", 2, 1, ["a", "b", "c"]],
  ] as const)("%s", (_label, index, offset, expected) => {
    expect(slugs(moveDraftExercise(list, index, offset))).toEqual(expected);
  });

  it("leaves the original list unchanged", () => {
    moveDraftExercise(list, 0, 1);
    expect(slugs(list)).toEqual(["a", "b", "c"]);
  });
});

describe("toTemplateBody", () => {
  it("drops the display names and keeps every target", () => {
    const body = toTemplateBody("Push day", [draft("bench", { targetReps: "5", restSeconds: 180, notes: "pause" })]);
    expect(body).toEqual({
      name: "Push day",
      exercises: [{ exerciseSlug: "bench", targetSets: 3, targetReps: "5", restSeconds: 180, notes: "pause" }],
    });
  });

  it.each([
    ["blank", "  "],
    ["empty", ""],
  ])("leaves out %s target reps, and trims the rest", (_label, targetReps) => {
    const body = toTemplateBody("Legs", [draft("squat", { targetReps }), draft("lunge", { targetReps: " 10 " })]);
    expect(body.exercises).toEqual([
      { exerciseSlug: "squat", targetSets: 3 },
      { exerciseSlug: "lunge", targetSets: 3, targetReps: "10" },
    ]);
  });
});

describe("toDraftExercises", () => {
  it("adds each exercise's name, falling back to the slug when it wasn't found", () => {
    const names = new Map([["bench", "Bench Press"]]);
    const saved = [{ exerciseSlug: "bench", targetSets: 3 }, { exerciseSlug: "gone", targetSets: 2 }];
    expect(toDraftExercises(saved, names)).toEqual([
      { exerciseSlug: "bench", exerciseName: "Bench Press", targetSets: 3 },
      { exerciseSlug: "gone", exerciseName: "gone", targetSets: 2 },
    ]);
  });
});
