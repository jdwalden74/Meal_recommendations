import { RecipeData } from "@/lib/datalayer";
import { readJsonObject } from "@/lib/requestBody";
import type { Recipe } from "@/lib/interfaces";
import { validateNewRecipe } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";

type NewRecipeBody = Pick<Recipe, "title" | "ingredients" | "steps" | "servings" | "macros"> &
  Partial<Pick<Recipe, "tags" | "notes" | "photoUrl" | "isFavorite">>;

// GET /api/cookbook?search=&tag=&favorites=true
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search") ?? undefined;
  const tag = searchParams.get("tag") ?? undefined;
  const favoritesOnly = searchParams.get("favorites") === "true";

  const data = new RecipeData();
  const recipes = await data.getRecipes(userId, { search, tag, favoritesOnly });
  return NextResponse.json(recipes);
}

// POST /api/cookbook
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateNewRecipe(body);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const { title, ingredients, steps, servings, macros, tags, notes, photoUrl, isFavorite } = body as NewRecipeBody;

  const data = new RecipeData();
  const result = await data.createRecipe({
    userId,
    title: title.trim(),
    ingredients,
    steps,
    servings,
    macros,
    tags: tags ?? [],
    notes,
    photoUrl,
    isFavorite: isFavorite ?? false,
  });

  return NextResponse.json({ insertedId: result.insertedId }, { status: 201 });
}
