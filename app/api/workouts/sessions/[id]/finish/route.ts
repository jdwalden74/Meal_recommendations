import { WorkoutSessionData } from "@/lib/datalayer";
import { getSessionUserId } from "@/lib/session";
import { isObjectId } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

// POST /api/workouts/sessions/[id]/finish — 404 when not the user's or already finished
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const finished = isObjectId(id) ? await new WorkoutSessionData().finishSession(userId, id) : null;
  if (!finished) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(finished);
}
