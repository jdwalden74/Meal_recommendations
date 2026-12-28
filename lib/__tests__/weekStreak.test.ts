import { describe, expect, it } from "vitest";
import { sessionsInWeek, weekStreak } from "@/lib/workouts/weekStreak";

// Weeks start on Sunday: Dec 27 2026, Dec 20, Dec 13, Dec 6. "Today" is Wednesday Dec 30.
const TODAY = "2026-12-30";

describe("sessionsInWeek", () => {
  it("counts the sessions from that Sunday to Saturday", () => {
    expect(sessionsInWeek(["2026-12-19", "2026-12-20", "2026-12-26", "2026-12-27"], "2026-12-20")).toBe(2);
  });

  it("is 0 with none that week", () => {
    expect(sessionsInWeek(["2026-12-13"], "2026-12-20")).toBe(0);
  });
});

describe("weekStreak (goal 2)", () => {
  it.each([
    ["this week and the two before met it", ["2026-12-27", "2026-12-28", "2026-12-21", "2026-12-24", "2026-12-14", "2026-12-15"], 3],
    ["this week isn't met yet: counts from last week", ["2026-12-28", "2026-12-21", "2026-12-24", "2026-12-14", "2026-12-15"], 2],
    ["a week short of the goal ends it", ["2026-12-21", "2026-12-24", "2026-12-14", "2026-11-30", "2026-12-01"], 1],
    ["a week with no sessions ends it", ["2026-12-21", "2026-12-24", "2026-12-07", "2026-12-08"], 1],
    ["last week missed it, though this week is underway", ["2026-12-28", "2026-12-14", "2026-12-15"], 0],
    ["there are no sessions", [], 0],
  ])("is %s → %i", (_, dates, streak) => {
    expect(weekStreak(dates, 2, TODAY)).toBe(streak);
  });

  it("counts a week across the new year", () => {
    expect(weekStreak(["2027-01-01", "2027-01-02"], 2, "2027-01-02")).toBe(1); // the week of Sun Dec 27 2026
  });
});

describe("weekStreak, other goals", () => {
  it("with a goal of 1, any week with a session keeps it going", () => {
    expect(weekStreak(["2026-12-29", "2026-12-22", "2026-12-15"], 1, TODAY)).toBe(3);
  });

  it("with a goal of 0, there's no streak (every week would meet it)", () => {
    expect(weekStreak(["2026-12-29"], 0, TODAY)).toBe(0);
  });
});
