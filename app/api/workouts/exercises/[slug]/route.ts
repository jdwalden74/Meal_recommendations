import { ExerciseData } from "@/lib/datalayer";
import { getSessionUserId } from "@/lib/session";
import { NextRequest, NextResponse } from "next/server";

// DELETE /api/workouts/exercises/[slug]   Archives your own exercise; it is never deleted, so
// sessions and templates that use its slug keep working. Seed exercises can't be archived (404).
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { slug } = await params;
  const archived = await new ExerciseData().archiveExercise(userId, slug);
  if (!archived) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ archived: true });
}
