import { ExerciseData, WorkoutSessionData, WorkoutTemplateData } from "@/lib/datalayer";
import type { SessionExercise, WorkoutTemplate } from "@/lib/interfaces";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { isValidIsoDate, validateSessionStart } from "@/lib/validation";
import { prefillSets } from "@/lib/workouts/prefill";
import { NextRequest, NextResponse } from "next/server";

const QUICK_WORKOUT_NAME = "Workout";

// GET /api/workouts/sessions?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive), newest first
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (!isValidIsoDate(from) || !isValidIsoDate(to) || from > to) {
    return NextResponse.json({ error: "from and to must be ISO dates (YYYY-MM-DD), from on or before to" }, { status: 400 });
  }

  const sessions = await new WorkoutSessionData().getSessionsInRange(userId, from, to);
  return NextResponse.json(sessions);
}

// POST /api/workouts/sessions   Body: { date, templateId? } — starts a session (one at a time)
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateSessionStart(body);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const date = body.date as string;
  const templateId = body.templateId as string | undefined;

  const sessionData = new WorkoutSessionData();
  const active = await sessionData.getActiveSession(userId);
  if (active) {
    return NextResponse.json({ error: "Finish your current workout first.", sessionId: active._id }, { status: 409 });
  }

  if (templateId === undefined) {
    const result = await sessionData.startSession(userId, { name: QUICK_WORKOUT_NAME, date, exercises: [] });
    return NextResponse.json({ insertedId: result.insertedId }, { status: 201 });
  }

  const template = await new WorkoutTemplateData().getTemplate(userId, templateId);
  if (!template) return NextResponse.json({ error: "Template not found" }, { status: 404 });
  const result = await sessionData.startSession(userId, {
    templateId,
    name: template.name,
    date,
    exercises: await exercisesFromTemplate(userId, template),
  });
  return NextResponse.json({ insertedId: result.insertedId }, { status: 201 });
}

/**
 * The template's exercises with their current names snapshotted and their sets prefilled from the
 * last finished session that had each exercise (design §5.3).
 */
async function exercisesFromTemplate(userId: string, template: WorkoutTemplate): Promise<SessionExercise[]> {
  const slugs = template.exercises.map((exercise) => exercise.exerciseSlug);
  const library = await new ExerciseData().getExercisesBySlugs(userId, slugs);
  const names = new Map(library.map((exercise) => [exercise.slug, exercise.name]));
  const sessionData = new WorkoutSessionData();
  return Promise.all(
    template.exercises.map(async (exercise) => ({
      exerciseSlug: exercise.exerciseSlug,
      // A slug can match no exercise (e.g. the library isn't seeded); the slug then stands in for its name.
      exerciseName: names.get(exercise.exerciseSlug) ?? exercise.exerciseSlug,
      sets: prefillSets(await sessionData.getLastFinishedWith(userId, exercise.exerciseSlug), exercise),
      ...(exercise.restSeconds !== undefined && { restSeconds: exercise.restSeconds }),
    }))
  );
}
