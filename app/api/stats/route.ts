import { getSessionUserId } from "@/lib/session";
import { previousRange } from "@/lib/stats/dateRange";
import { parseStatsQuery } from "@/lib/stats/query";
import { STATS_SOURCE_IDS } from "@/lib/stats/sources";
import { userStats } from "@/lib/stats/userStats";
import { NextRequest, NextResponse } from "next/server";

// GET /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&sources=meals,ratings&compare=previous
// The signed-in user's stats for the range (Wrapped), and with compare=previous the same stats
// for the period of the same length just before it.
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const query = parseStatsQuery(new URL(req.url).searchParams, STATS_SOURCE_IDS);
  if (typeof query === "string") return NextResponse.json({ error: query }, { status: 400 });

  const ranges = query.comparePrevious ? [query.range, previousRange(query.range)] : [query.range];
  const [current, previous] = await userStats(userId, ranges, query.sources);
  return NextResponse.json(previous ? { ...current, previous } : current);
}
