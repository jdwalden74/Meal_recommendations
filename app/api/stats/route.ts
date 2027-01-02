import { UserPreferencesData } from "@/lib/datalayer";
import { getSessionUserId } from "@/lib/session";
import { previousRange } from "@/lib/stats/dateRange";
import { parseStatsQuery } from "@/lib/stats/query";
import { computeStats } from "@/lib/stats/registry";
import { STATS_SOURCE_IDS } from "@/lib/stats/sources";
import type { DateRange } from "@/lib/stats/types";
import { NextRequest, NextResponse } from "next/server";

// GET /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&sources=meals,ratings&compare=previous
// The signed-in user's stats for the range (Wrapped), and with compare=previous the same stats
// for the period of the same length just before it.
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const query = parseStatsQuery(new URL(req.url).searchParams, STATS_SOURCE_IDS);
  if (typeof query === "string") return NextResponse.json({ error: query }, { status: 400 });

  const caloricTarget = (await new UserPreferencesData().getPreferences(userId))?.caloricTarget;
  const statsFor = async (range: DateRange) => ({
    range,
    stats: await computeStats({ userId, range, caloricTarget }, query.sources),
  });

  if (!query.comparePrevious) return NextResponse.json(await statsFor(query.range));
  const [current, previous] = await Promise.all([statsFor(query.range), statsFor(previousRange(query.range))]);
  return NextResponse.json({ ...current, previous });
}
