import { WorkoutSessionData } from "@/lib/datalayer";
import { getSessionUserId } from "@/lib/session";
import { completedSets } from "@/lib/workouts/prefill";
import { NextRequest, NextResponse } from "next/server";

// GET /api/workouts/exercises/[slug]/last   Your completed sets of this exercise in the last finished
// session that had any ([] when none), for an exercise added mid-workout (design §5.3).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { slug } = await params;
  const lastSession = await new WorkoutSessionData().getLastFinishedWith(userId, slug);
  return NextResponse.json(completedSets(lastSession, slug));
}
