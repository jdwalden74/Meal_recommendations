import { WorkoutTemplateData } from "@/lib/datalayer";
import type { TemplateExercise } from "@/lib/interfaces";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { validateWorkoutTemplate } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

// GET /api/workouts/templates
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const templates = await new WorkoutTemplateData().getTemplates(userId);
  return NextResponse.json(templates);
}

// POST /api/workouts/templates   Body: { name, exercises }
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateWorkoutTemplate(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const result = await new WorkoutTemplateData().createTemplate(userId, {
    name: (body.name as string).trim(),
    exercises: body.exercises as TemplateExercise[],
  });
  return NextResponse.json({ insertedId: result.insertedId }, { status: 201 });
}
