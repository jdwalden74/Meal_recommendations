import { endOfYear, startOfMonth, startOfYear, subDays, subYears } from "date-fns";
import { isoDate } from "@/lib/stats/dateRange";
import { parseStatsQuery } from "@/lib/stats/query";
import type { DateRange } from "@/lib/stats/types";

// Wrapped's range presets (decision 2: presets plus a custom from/to). The current year and month
// run to today, so "vs. previous period" (the same number of days just before) compares equal
// elapsed lengths rather than a part period with a whole one.

export type RangePreset = "thisYear" | "lastYear" | "thisMonth" | "last30Days";

export const RANGE_PRESETS: { id: RangePreset; label: string }[] = [
  { id: "thisYear", label: "This year" },
  { id: "lastYear", label: "Last year" },
  { id: "thisMonth", label: "This month" },
  { id: "last30Days", label: "Last 30 days" },
];

const LAST_DAYS = 30;
export const DEFAULT_PRESET: RangePreset = "thisYear";

/** The preset's dates as of `today`. */
export function presetRange(preset: RangePreset, today = new Date()): DateRange {
  switch (preset) {
    case "thisYear":
      return { from: isoDate(startOfYear(today)), to: isoDate(today) };
    case "lastYear": {
      const lastYear = subYears(today, 1);
      return { from: isoDate(startOfYear(lastYear)), to: isoDate(endOfYear(lastYear)) };
    }
    case "thisMonth":
      return { from: isoDate(startOfMonth(today)), to: isoDate(today) };
    case "last30Days":
      return { from: isoDate(subDays(today, LAST_DAYS - 1)), to: isoDate(today) };
  }
}

export interface WrappedRange {
  range: DateRange;
  preset?: RangePreset; // absent for a custom from/to
}

/**
 * The range the Wrapped page was asked for: a custom `from`/`to` when either is given (the first
 * error if they aren't a valid range), otherwise the preset, or the default for an unknown one.
 */
export function wrappedRange(params: { preset?: string; from?: string; to?: string }, today = new Date()): WrappedRange | string {
  if (params.from !== undefined || params.to !== undefined) {
    const query = parseStatsQuery(new URLSearchParams({ from: params.from ?? "", to: params.to ?? "" }), []);
    return typeof query === "string" ? query : { range: query.range };
  }
  const preset = RANGE_PRESETS.find(({ id }) => id === params.preset)?.id ?? DEFAULT_PRESET;
  return { range: presetRange(preset, today), preset };
}
