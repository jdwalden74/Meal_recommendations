import type { ActivityWorkout, DailyActivity } from "@/lib/interfaces";

// A day can have a record per source. Their steps and active calories measure the same day, so the
// day takes the highest of each rather than the sum. Workouts come from every source, except an
// in-app workout that overlaps another source's: that's the same session also recorded by a watch
// (docs/design/workout-tracker.md §7).

const MS_PER_MINUTE = 60_000;

/** How many days of activity, ending today, the dashboard and the meal chat show. */
export const RECENT_ACTIVITY_DAYS = 3;

export interface DayTotals {
  date: string;
  steps: number;
  activeCalories: number;
}

/** A day's merged activity: its totals plus the workouts left after dropping in-app duplicates. */
export interface ActivityDay extends DayTotals {
  workouts: ActivityWorkout[];
}

/** One entry per date with the highest steps and active calories any source reported for it. */
export function dailyTotals(records: DailyActivity[]): DayTotals[] {
  const byDate = new Map<string, DayTotals>();
  for (const { date, steps, activeCalories } of records) {
    const day = byDate.get(date) ?? { date, steps: 0, activeCalories: 0 };
    byDate.set(date, { date, steps: Math.max(day.steps, steps), activeCalories: Math.max(day.activeCalories, activeCalories) });
  }
  return [...byDate.values()];
}

/** Every source's workouts, leaving out in-app ones whose time overlaps a workout from another source. */
export function distinctWorkouts(records: DailyActivity[]): ActivityWorkout[] {
  const fromApp = records.filter((record) => record.source === "app").flatMap((record) => record.workouts);
  const fromOthers = records.filter((record) => record.source !== "app").flatMap((record) => record.workouts);
  return [...fromOthers, ...fromApp.filter((workout) => !fromOthers.some((other) => overlaps(workout, other)))];
}

function overlaps(a: ActivityWorkout, b: ActivityWorkout): boolean {
  const end = (workout: ActivityWorkout) => workout.start.getTime() + workout.durationMinutes * MS_PER_MINUTE;
  return a.start.getTime() < end(b) && b.start.getTime() < end(a);
}

/** The recent-activity window as YYYY-MM-DD dates, in UTC like the rest of the meal chat's dates. */
export function recentActivityRange(now: Date): { from: string; to: string } {
  const from = new Date(now);
  from.setUTCDate(from.getUTCDate() - (RECENT_ACTIVITY_DAYS - 1));
  return { from: from.toISOString().split("T")[0], to: now.toISOString().split("T")[0] };
}

/** The merged days that have any steps, active calories or workouts, oldest first. */
export function activeDays(records: DailyActivity[]): ActivityDay[] {
  return dailyTotals(records)
    .map((day) => ({ ...day, workouts: distinctWorkouts(records.filter((record) => record.date === day.date)) }))
    .filter((day) => day.steps > 0 || day.activeCalories > 0 || day.workouts.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}
