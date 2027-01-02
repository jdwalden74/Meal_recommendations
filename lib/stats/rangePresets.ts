import { endOfYear, startOfMonth, startOfYear, subDays, subYears } from "date-fns";
import { isoDate } from "@/lib/stats/dateRange";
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
