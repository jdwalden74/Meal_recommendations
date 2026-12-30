import { ActivityData } from "@/lib/datalayer";
import type { DailyActivity } from "@/lib/interfaces";
import { sum } from "@/lib/stats/sum";
import type { Stat, StatValue, StatsContext, StatsDataSource } from "@/lib/stats/types";
import { maxBy } from "@/lib/workouts/personalRecords";

// Activity stats for Wrapped (docs/design/wrapped.md §3). A day can have a record per source; their
// steps and active calories measure the same day, so the day takes the highest of each rather than
// the sum (the in-app source records 0 for both). Workouts are counted from every source.

const SOURCE_ID = "activity";

interface DayTotals {
  date: string;
  steps: number;
  activeCalories: number;
}

export const activitySource: StatsDataSource<DailyActivity> = {
  id: SOURCE_ID,
  label: "Activity",
  load: ({ userId, range }: StatsContext) => new ActivityData().getRange(userId, range.from, range.to),
  compute: computeActivityStats,
};

/** Total steps, best step day, total active calories and workouts by type; stats with nothing to count are left out. */
export function computeActivityStats(records: DailyActivity[]): Stat[] {
  const stat = (id: string, title: string, value: StatValue, sampleSize: number): Stat => ({
    id: `${SOURCE_ID}.${id}`,
    sourceId: SOURCE_ID,
    title,
    value,
    sampleSize,
  });
  const days = dailyTotals(records);
  const totalSteps = sum(days.map((day) => day.steps));
  const totalActiveCalories = sum(days.map((day) => day.activeCalories));
  const workouts = records.flatMap((record) => record.workouts);
  const stats: Stat[] = [];

  if (totalSteps > 0) {
    const best = maxBy(days, (day) => day.steps)!;
    stats.push(
      stat("totalSteps", "Total steps", { kind: "number", value: totalSteps, unit: "steps" }, days.length),
      stat("bestStepsDay", "Best day for steps", { kind: "ranking", items: [{ label: best.date, value: best.steps }] }, days.length)
    );
  }
  if (totalActiveCalories > 0) {
    const value: StatValue = { kind: "number", value: Math.round(totalActiveCalories), unit: "kcal" };
    stats.push(stat("totalActiveCalories", "Active calories burned", value, days.length));
  }
  if (workouts.length > 0) {
    stats.push(stat("workoutsByType", "Workouts by type", { kind: "ranking", items: countByType(workouts) }, workouts.length));
  }
  return stats;
}

/** One entry per date with the highest steps and active calories any source reported for it. */
function dailyTotals(records: DailyActivity[]): DayTotals[] {
  const byDate = new Map<string, DayTotals>();
  for (const { date, steps, activeCalories } of records) {
    const day = byDate.get(date) ?? { date, steps: 0, activeCalories: 0 };
    byDate.set(date, { date, steps: Math.max(day.steps, steps), activeCalories: Math.max(day.activeCalories, activeCalories) });
  }
  return [...byDate.values()];
}

/** Workout counts per type, most first (ties in first-seen order). */
function countByType(workouts: DailyActivity["workouts"]): { label: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const { type } of workouts) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}
