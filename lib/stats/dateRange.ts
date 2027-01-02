import { addDays, differenceInCalendarDays, format, parseISO, subDays } from "date-fns";
import type { DateRange } from "@/lib/stats/types";

/** The day as "YYYY-MM-DD", in server time. */
export const isoDate = (day: Date) => format(day, "yyyy-MM-dd");

/** A range of days as instants: from the start of `from` up to (not including) the day after `to`, in server time. */
export function rangeBounds({ from, to }: DateRange): { start: Date; end: Date } {
  return { start: parseISO(from), end: addDays(parseISO(to), 1) };
}

/** Whether `time` falls on one of the range's days. */
export function isInRange(time: Date | undefined, range: DateRange): boolean {
  if (!time) return false;
  const { start, end } = rangeBounds(range);
  return time >= start && time < end;
}

/** The period of as many days as `range` that ends the day before it starts. */
export function previousRange({ from, to }: DateRange): DateRange {
  const start = parseISO(from);
  const days = differenceInCalendarDays(parseISO(to), start) + 1;
  return { from: isoDate(subDays(start, days)), to: isoDate(subDays(start, 1)) };
}
