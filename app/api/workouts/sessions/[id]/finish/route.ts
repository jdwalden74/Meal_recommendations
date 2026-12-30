import { ActivityData, WorkoutSessionData } from "@/lib/datalayer";
import { getSessionUserId } from "@/lib/session";
import { isObjectId } from "@/lib/validation";
import { appActivityFor } from "@/lib/workouts/appActivity";
import { NextRequest, NextResponse } from "next/server";

// POST /api/workouts/sessions/[id]/finish — 404 when not the user's or already finished
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const sessions = new WorkoutSessionData();
  const finished = isObjectId(id) ? await sessions.finishSession(userId, id) : null;
  if (!finished) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // The session is already finished, so a failed activity write is logged rather than failing the request.
  try {
    const sameDay = await sessions.getSessionsInRange(userId, finished.date, finished.date);
    await new ActivityData().upsertDay(userId, finished.date, "app", appActivityFor(sameDay));
  } catch (err) {
    console.error("[POST /api/workouts/sessions/[id]/finish] activity", err);
  }
  return NextResponse.json(finished);
}
