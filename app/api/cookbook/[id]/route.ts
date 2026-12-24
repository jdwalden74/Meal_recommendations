import { RecipeData } from "@/lib/datalayer";
import { readJsonObject } from "@/lib/requestBody";
import { validateRecipeUpdate } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";

// GET /api/cookbook/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const data = new RecipeData();
  const recipe = await data.getRecipe(userId, id);
  if (!recipe) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(recipe);
}

// PUT /api/cookbook/[id]
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;

  // Only allow known mutable fields
  const allowed = ["title", "photoUrl", "ingredients", "steps", "servings", "macros", "tags", "notes", "isFavorite", "lastCooked", "savedToCookbook"];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in body) updates[key] = body[key];
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
  }
  const error = validateRecipeUpdate(updates);
  if (error) return NextResponse.json({ error }, { status: 400 });
  // Stored as a Date, matching Recipe.lastCooked, so it sorts and compares as a date.
  if (typeof updates.lastCooked === "string") updates.lastCooked = new Date(updates.lastCooked);

  const data = new RecipeData();
  const updated = await data.updateRecipe(userId, id, updates);
  if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(updated);
}

// DELETE /api/cookbook/[id]
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const data = new RecipeData();
  const result = await data.deleteRecipe(userId, id);
  if (result.deletedCount === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
