import { ExerciseData } from "@/lib/datalayer";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { parseExerciseSearch, toNewExerciseFields, validateNewExercise } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

// GET /api/workouts/exercises?q=&muscle=&equipment=   Your own exercises first, then seed.
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const search = parseExerciseSearch(new URL(req.url).searchParams);
  if (typeof search === "string") return NextResponse.json({ error: search }, { status: 400 });

  const exercises = await new ExerciseData().searchExercises(userId, search);
  return NextResponse.json(exercises);
}

// POST /api/workouts/exercises   Body: { name, kind, primaryMuscles, secondaryMuscles?, equipment? }
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateNewExercise(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const exercise = await new ExerciseData().createExercise(userId, toNewExerciseFields(body));
  return NextResponse.json(exercise, { status: 201 });
}
