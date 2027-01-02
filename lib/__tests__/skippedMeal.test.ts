import { describe, expect, it } from "vitest";
import type { Meal } from "@/lib/interfaces";
import { withSkipped } from "@/lib/skippedMeal";

const NOW = new Date("2026-12-24T19:30:00.000Z");
const pasta: Meal = { id: "m1", name: "Pasta", type: "dinner", time: "", image: "", nutrition: { calories: 900, protein: 30, carbs: 120, fat: 30 } };

describe("withSkipped", () => {
  it("marks the meal skipped, saying when", () => {
    expect(withSkipped(pasta, true, NOW)).toEqual({ ...pasta, skipped: true, skippedAt: "2026-12-24T19:30:00.000Z" });
  });

  it("unmarks a skipped meal and drops when it was skipped", () => {
    const skipped = { ...pasta, skipped: true, skippedAt: "2026-12-20T08:00:00.000Z" };
    expect(withSkipped(skipped, false, NOW)).toEqual({ ...pasta, skipped: false, skippedAt: undefined });
  });
});
