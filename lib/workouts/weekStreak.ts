import { addWeeks, format, parseISO } from "date-fns";
import { weekStartOf } from "@/lib/workouts/history";

/** How many of `dates` (finished sessions' "YYYY-MM-DD" days) fall in the week starting `weekStart`. */
export function sessionsInWeek(dates: string[], weekStart: string): number {
  return dates.filter((date) => weekStartOf(date) === weekStart).length;
}

/**
 * Weeks in a row that met the goal of `goal` sessions (design §5.7), counting back from the week of
 * `today`. This week counts once it meets the goal; until then the streak runs to last week, so a
 * week in progress doesn't break it.
 */
export function weekStreak(dates: string[], goal: number, today: string): number {
  if (goal < 1) return 0; // every week would meet it, back forever
  const met = (weekStart: string) => sessionsInWeek(dates, weekStart) >= goal;
  const weekBefore = (weekStart: string) => format(addWeeks(parseISO(weekStart), -1), "yyyy-MM-dd");

  let week = weekStartOf(today);
  if (!met(week)) week = weekBefore(week);
  let streak = 0;
  for (; met(week); week = weekBefore(week)) streak++;
  return streak;
}
