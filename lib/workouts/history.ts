import { format, parseISO, startOfWeek } from "date-fns";
import type { WorkoutSession } from "@/lib/interfaces";

export interface HistoryWeek {
  weekStart: string; // "YYYY-MM-DD", the Sunday the week starts on (like the meal calendar)
  sessions: WorkoutSession[];
}

/** The Sunday starting the week of a "YYYY-MM-DD" date, as "YYYY-MM-DD" (like the meal calendar). */
export function weekStartOf(date: string): string {
  return format(startOfWeek(parseISO(date)), "yyyy-MM-dd");
}

/** Newest-first sessions grouped by the week of their date (design §5.4), keeping their order. */
export function groupByWeek(sessions: WorkoutSession[]): HistoryWeek[] {
  const weeks: HistoryWeek[] = [];
  for (const session of sessions) {
    const weekStart = weekStartOf(session.date);
    const current = weeks.at(-1);
    if (current?.weekStart === weekStart) current.sessions.push(session);
    else weeks.push({ weekStart, sessions: [session] });
  }
  return weeks;
}

/** A session's "YYYY-MM-DD" date as shown in history, e.g. "Sat, Dec 26". */
export function describeDate(date: string): string {
  return format(parseISO(date), "EEE, MMM d");
}
