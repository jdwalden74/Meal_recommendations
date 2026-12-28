import { describe, expect, it } from "vitest";
import type { ProgressPoint } from "@/lib/workouts/exerciseProgress";
import { chartLayout, PROGRESS_METRICS } from "@/lib/workouts/progressChart";
import { toKg } from "@/lib/workouts/units";

const point = (date: string, e1rmKg: number | null, bestKg: number, volumeKg: number): ProgressPoint => ({
  sessionId: date,
  date,
  e1rmKg,
  bestSet: { weightKg: bestKg, reps: 5 },
  volumeKg,
});

// Newest first, as the page has them.
const POINTS = [point("2026-12-26", 120, 100, 3000), point("2026-12-19", null, 0, 0), point("2026-12-12", 100, 90, 1000)];

describe("chartLayout", () => {
  it("places sessions oldest on the left, lowest at the bottom, highest at the top", () => {
    expect(chartLayout(POINTS, "e1rm", 300, 100)).toEqual({
      minKg: 100,
      maxKg: 120,
      dots: [
        { date: "2026-12-12", kg: 100, x: 0, y: 100 },
        { date: "2026-12-26", kg: 120, x: 300, y: 0 },
      ],
    });
  });

  it("spaces dots evenly and scales values between the lowest and highest", () => {
    const points = [point("c", 110, 0, 0), point("b", 105, 0, 0), point("a", 100, 0, 0)];
    expect(chartLayout(points, "e1rm", 300, 100)?.dots.map(({ x, y }) => [x, y])).toEqual([[0, 100], [150, 50], [300, 0]]);
  });

  it.each([
    ["bestSet", [90, 100]],
    ["volume", [1000, 3000]],
  ] as const)("charts %s, leaving out sessions with only bodyweight sets", (metric, kgs) => {
    expect(chartLayout(POINTS, metric, 300, 100)?.dots.map((dot) => dot.kg)).toEqual(kgs);
  });

  it("puts a single session in the middle", () => {
    expect(chartLayout([point("a", 100, 90, 500)], "e1rm", 300, 100)?.dots).toEqual([{ date: "a", kg: 100, x: 150, y: 50 }]);
  });

  it("draws the same value every time as a flat line across the middle", () => {
    const points = [point("b", 100, 90, 500), point("a", 100, 90, 500)];
    expect(chartLayout(points, "e1rm", 300, 100)?.dots.map(({ x, y }) => [x, y])).toEqual([[0, 50], [300, 50]]);
  });

  it("is null when no session has a value to chart", () => {
    expect(chartLayout([point("a", null, 0, 0)], "e1rm", 300, 100)).toBeNull();
    expect(chartLayout([], "volume", 300, 100)).toBeNull();
  });
});

describe("PROGRESS_METRICS", () => {
  const describeAs = (metric: string, kg: number) => PROGRESS_METRICS.find((each) => each.metric === metric)?.describe(kg);

  it.each([
    ["e1rm", "257 lb"],
    ["bestSet", "257.2 lb"],
    ["volume", "257 lb"],
  ])("reads %s values as %s (a best set as lifted, totals in whole lb)", (metric, text) => {
    expect(describeAs(metric, toKg(257.2, "lb"))).toBe(text);
  });
});
