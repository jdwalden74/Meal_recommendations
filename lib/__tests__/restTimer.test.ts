import { describe, expect, it } from "vitest";
import { restEndsAt, restSecondsLeft } from "@/lib/workouts/restTimer";

const NOW = 1_000_000;
const todo = { reps: 8, completed: false };
const done = { reps: 8, completed: true };
const bench = (sets = [todo, todo], restSeconds?: number) => ({ exerciseSlug: "bench", exerciseName: "Bench", sets, restSeconds });

describe("restEndsAt", () => {
  it.each([
    ["ticking a set starts the exercise's rest", bench([todo, todo], 90), [done, todo], NOW + 90_000],
    ["without a rest of its own, the 2-minute default", bench(), [todo, done], NOW + 120_000],
    ["a rest of 0 still counts as a rest that is over at once", bench([todo], 0), [done], NOW],
    ["unticking starts none", bench([done, todo], 90), [todo, todo], null],
    ["changing weight or reps starts none", bench([done], 90), [{ ...done, reps: 9 }], null],
    ["removing a done set starts none", bench([done, todo], 90), [todo], null],
  ])("%s", (_, exercise, newSets, endsAt) => {
    expect(restEndsAt(exercise, newSets, NOW)).toBe(endsAt);
  });
});

describe("restSecondsLeft", () => {
  it.each([
    [NOW + 90_000, 90],
    [NOW + 89_001, 90],
    [NOW + 1, 1],
    [NOW, 0],
    [NOW - 5_000, 0],
  ])("ending at %i leaves %i s", (endsAt, left) => {
    expect(restSecondsLeft(endsAt, NOW)).toBe(left);
  });
});
