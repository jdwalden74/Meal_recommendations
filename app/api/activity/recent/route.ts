import { activeDays, recentActivityRange } from "@/lib/activity/dailyActivity";
import { ActivityData } from "@/lib/datalayer";
import { getSessionUserId } from "@/lib/session";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// GET /api/activity/recent — the user's last few days with activity, sources merged, oldest first
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { from, to } = recentActivityRange(new Date());
  const records = await new ActivityData().getRange(userId, from, to);
  return NextResponse.json(activeDays(records));
}
