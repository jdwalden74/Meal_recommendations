import { differenceInCalendarDays, parseISO } from "date-fns";
import type { DateRange } from "@/lib/stats/types";
import { isValidIsoDate } from "@/lib/validation";

export const MAX_RANGE_DAYS = 366; // a leap year

export interface StatsQuery {
  range: DateRange;
  sources?: string[]; // only these sources; all when absent
  comparePrevious: boolean; // also the previous period of the same length
}

/**
 * `?from=YYYY-MM-DD&to=YYYY-MM-DD&sources=meals,ratings&compare=previous` as a query, or the
 * first error. `sourceIds` are the sources that can be asked for.
 */
export function parseStatsQuery(params: URLSearchParams, sourceIds: string[]): StatsQuery | string {
  const from = params.get("from");
  const to = params.get("to");
  if (!isValidIsoDate(from)) return "from must be a date (YYYY-MM-DD)";
  if (!isValidIsoDate(to)) return "to must be a date (YYYY-MM-DD)";
  const days = differenceInCalendarDays(parseISO(to), parseISO(from)) + 1;
  if (days < 1) return "from must not be after to";
  if (days > MAX_RANGE_DAYS) return `the range can be at most ${MAX_RANGE_DAYS} days`;

  // An empty value means no filter, like the other list filters.
  const sourcesParam = params.get("sources");
  const sources = sourcesParam ? sourcesParam.split(",").map((id) => id.trim()) : undefined;
  if (sources?.some((id) => !sourceIds.includes(id))) return `sources must be from: ${sourceIds.join(", ")}`;

  const compare = params.get("compare");
  if (compare !== null && compare !== "previous") return "compare must be previous";

  return { range: { from, to }, sources, comparePrevious: compare === "previous" };
}
