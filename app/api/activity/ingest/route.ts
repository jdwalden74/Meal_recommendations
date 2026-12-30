import { hashIngestToken } from "@/lib/activity/ingestToken";
import { ActivityData, IngestTokenData } from "@/lib/datalayer";
import { readJsonObject } from "@/lib/requestBody";
import { toIngestedDays, validateActivityIngest } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

const BEARER = /^Bearer (\S+)$/i; // auth schemes are case-insensitive

// POST /api/activity/ingest   Authorization: Bearer <ingest token>   Body: { days }
// Called by the Apple Health Shortcut, so there is no sign-in: the token says whose activity it is.
// Re-sending a day overwrites it.
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.match(BEARER)?.[1];
  const owner = token ? await new IngestTokenData().findByHash(hashIngestToken(token)) : null;
  if (!owner) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateActivityIngest(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const days = toIngestedDays(body.days as unknown[]);
  const activity = new ActivityData();
  await Promise.all(
    days.map(({ date, steps, activeCalories, workouts }) =>
      activity.upsertDay(owner.userId, date, "apple_health", { steps, activeCalories, workouts })
    )
  );
  return NextResponse.json({ saved: days.length });
}
