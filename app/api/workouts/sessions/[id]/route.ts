import { WorkoutSessionData } from "@/lib/datalayer";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { isObjectId, toSessionExercises, validateSessionExercises } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

// PUT /api/workouts/sessions/[id]   Body: { exercises } — saves every exercise and set
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!isObjectId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateSessionExercises(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const exercises = toSessionExercises(body.exercises as unknown[]);
  const updated = await new WorkoutSessionData().replaceExercises(userId, id, exercises);
  if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(updated);
}
