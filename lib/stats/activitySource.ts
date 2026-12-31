import { ActivityData } from "@/lib/datalayer";
import { dailyTotals, distinctWorkouts } from "@/lib/activity/dailyActivity";
import type { ActivityWorkout, DailyActivity } from "@/lib/interfaces";
import { sum } from "@/lib/stats/sum";
import type { Stat, StatValue, StatsContext, StatsDataSource } from "@/lib/stats/types";
import { maxBy } from "@/lib/workouts/personalRecords";

// Activity stats for Wrapped (docs/design/wrapped.md §3). Sources are merged as in
// lib/activity/dailyActivity.ts; the in-app source records 0 steps and calories, so its days don't
// count as measured.

const SOURCE_ID = "activity";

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
  const stepDays = days.filter((day) => day.steps > 0).length;
  const calorieDays = days.filter((day) => day.activeCalories > 0).length;
  const workouts = distinctWorkouts(records);
  const stats: Stat[] = [];

  if (totalSteps > 0) {
    const best = maxBy(days, (day) => day.steps)!;
    stats.push(
      stat("totalSteps", "Total steps", { kind: "number", value: totalSteps, unit: "steps" }, stepDays),
      stat("bestStepsDay", "Best day for steps", { kind: "ranking", items: [{ label: best.date, value: best.steps }] }, stepDays)
    );
  }
  if (totalActiveCalories > 0) {
    const value: StatValue = { kind: "number", value: Math.round(totalActiveCalories), unit: "kcal" };
    stats.push(stat("totalActiveCalories", "Active calories burned", value, calorieDays));
  }
  if (workouts.length > 0) {
    stats.push(stat("workoutsByType", "Workouts by type", { kind: "ranking", items: countByType(workouts) }, workouts.length));
  }
  return stats;
}

/** Workout counts per type, most first (ties in first-seen order). */
function countByType(workouts: ActivityWorkout[]): { label: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const { type } of workouts) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}
