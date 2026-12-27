import { describe, expect, it } from "vitest";
import { sessionSummary } from "@/lib/workouts/sessionSummary";

const START = new Date("2026-12-27T10:00:00Z");
const exercise = (sets: object[]) => ({ exerciseSlug: "bench", exerciseName: "Bench Press", sets: sets.map((set) => ({ completed: true, ...set })) });

describe("sessionSummary", () => {
  it("counts ticked working sets and their weight × reps", () => {
    const exercises = [
      exercise([{ weightKg: 60, reps: 8 }, { weightKg: 60, reps: 6 }]),
      exercise([{ reps: 12 }]), // bodyweight: a set, no volume
    ];

    expect(sessionSummary(exercises, START, new Date("2026-12-27T10:45:00Z"))).toEqual({ minutes: 45, sets: 3, volumeKg: 840 });
  });

  it.each([
    ["unticked", { weightKg: 100, reps: 5, completed: false }],
    ["warm-up", { weightKg: 40, reps: 10, isWarmup: true }],
  ])("leaves out %s sets", (_, set) => {
    expect(sessionSummary([exercise([set])], START, START)).toEqual({ minutes: 0, sets: 0, volumeKg: 0 });
  });

  it("rounds the duration to the nearest minute", () => {
    expect(sessionSummary([], START, new Date("2026-12-27T10:30:31Z")).minutes).toBe(31);
  });
});
