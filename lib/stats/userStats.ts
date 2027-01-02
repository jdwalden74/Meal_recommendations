import { UserPreferencesData } from "@/lib/datalayer";
import { computeStats } from "@/lib/stats/registry";
import "@/lib/stats/sources";
import type { DateRange, Stat } from "@/lib/stats/types";

export interface RangeStats {
  range: DateRange;
  stats: Stat[];
}

/** The user's stats for each range, in order, with their calorie target; only `sources` when given. */
export async function userStats(userId: string, ranges: DateRange[], sources?: string[]): Promise<RangeStats[]> {
  const caloricTarget = (await new UserPreferencesData().getPreferences(userId))?.caloricTarget;
  return Promise.all(ranges.map(async (range) => ({ range, stats: await computeStats({ userId, range, caloricTarget }, sources) })));
}
