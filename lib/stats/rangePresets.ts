import { endOfMonth, endOfYear, format, startOfMonth, startOfYear, subDays, subYears } from "date-fns";
import type { DateRange } from "@/lib/stats/types";

// Wrapped's range presets (decision 2: presets plus a custom from/to). Whole calendar periods, so
// "vs. previous period" for a year is the year before.

export type RangePreset = "thisYear" | "lastYear" | "thisMonth" | "last30Days";

export const RANGE_PRESETS: { id: RangePreset; label: string }[] = [
  { id: "thisYear", label: "This year" },
  { id: "lastYear", label: "Last year" },
  { id: "thisMonth", label: "This month" },
  { id: "last30Days", label: "Last 30 days" },
];

const LAST_DAYS = 30;
const iso = (day: Date) => format(day, "yyyy-MM-dd");

/** The preset's dates as of `today`. */
export function presetRange(preset: RangePreset, today = new Date()): DateRange {
  switch (preset) {
    case "thisYear":
      return { from: iso(startOfYear(today)), to: iso(endOfYear(today)) };
    case "lastYear": {
      const lastYear = subYears(today, 1);
      return { from: iso(startOfYear(lastYear)), to: iso(endOfYear(lastYear)) };
    }
    case "thisMonth":
      return { from: iso(startOfMonth(today)), to: iso(endOfMonth(today)) };
    case "last30Days":
      return { from: iso(subDays(today, LAST_DAYS - 1)), to: iso(today) };
  }
}
