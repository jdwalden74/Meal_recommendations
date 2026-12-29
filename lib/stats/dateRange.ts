import { addDays, parseISO } from "date-fns";
import type { DateRange } from "@/lib/stats/types";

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
