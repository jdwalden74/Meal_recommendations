import { WorkoutTemplateData } from "@/lib/datalayer";
import type { TemplateExercise } from "@/lib/interfaces";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { isObjectId, validateWorkoutTemplate } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

type IdParams = { params: Promise<{ id: string }> };

function notFound() {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

// GET /api/workouts/templates/[id]
export async function GET(_req: NextRequest, { params }: IdParams) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!isObjectId(id)) return notFound();
  const template = await new WorkoutTemplateData().getTemplate(userId, id);
  return template ? NextResponse.json(template) : notFound();
}

// PUT /api/workouts/templates/[id]   Body: { name, exercises } (replaces both)
export async function PUT(req: NextRequest, { params }: IdParams) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!isObjectId(id)) return notFound();
  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateWorkoutTemplate(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const updated = await new WorkoutTemplateData().updateTemplate(userId, id, {
    name: (body.name as string).trim(),
    exercises: body.exercises as TemplateExercise[],
  });
  return updated ? NextResponse.json(updated) : notFound();
}

// DELETE /api/workouts/templates/[id]
export async function DELETE(_req: NextRequest, { params }: IdParams) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!isObjectId(id)) return notFound();
  const result = await new WorkoutTemplateData().deleteTemplate(userId, id);
  return result.deletedCount === 0 ? notFound() : NextResponse.json({ deleted: true });
}
