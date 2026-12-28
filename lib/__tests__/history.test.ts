import { describe, expect, it } from "vitest";
import type { WorkoutSession } from "@/lib/interfaces";
import { groupByWeek } from "@/lib/workouts/history";

const session = (date: string) => ({ date }) as WorkoutSession;
const weeksOf = (dates: string[]) =>
  groupByWeek(dates.map(session)).map((week) => [week.weekStart, week.sessions.map((s) => s.date)]);

describe("groupByWeek", () => {
  it("is empty with no sessions", () => {
    expect(groupByWeek([])).toEqual([]);
  });

  it("groups newest-first sessions into Sunday-to-Saturday weeks, keeping their order", () => {
    expect(weeksOf(["2026-12-26", "2026-12-20", "2026-12-20", "2026-12-19", "2026-12-13"])).toEqual([
      ["2026-12-20", ["2026-12-26", "2026-12-20", "2026-12-20"]], // Sat 26th back to Sun 20th
      ["2026-12-13", ["2026-12-19", "2026-12-13"]],
    ]);
  });

  it("starts a week across a month and year boundary on the right Sunday", () => {
    expect(weeksOf(["2027-01-02", "2026-12-27"])).toEqual([["2026-12-27", ["2027-01-02", "2026-12-27"]]]);
  });

  it("skips weeks with no sessions rather than listing them empty", () => {
    expect(weeksOf(["2026-12-21", "2026-11-30"]).map(([week]) => week)).toEqual(["2026-12-20", "2026-11-29"]);
  });
});
