import { NextResponse } from "next/server";
import { MealPlanData, RecipeData } from "@/lib/datalayer";
import { MealType } from "@/lib/interfaces";
import { placeRecipe } from "@/lib/mealPlanRecipes";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { validateRecipePlacement } from "@/lib/validation";

// ─── POST /api/meal-plan/recipe ────────────────────────────────────────────────
// Puts one of the user's cookbook recipes into a meal slot, linked by recipeId.
// Body: { recipeId: string; weekStartDate: string; date: string; mealType: MealType }
// Returns the updated day.

export async function POST(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await readJsonObject(request);
    if (body instanceof NextResponse) return body;

    const error = validateRecipePlacement(body);
    if (error) return Response.json({ error }, { status: 400 });

    const recipeId = body.recipeId as string;
    const weekStartDate = body.weekStartDate as string;
    const date = body.date as string;

    const recipe = await new RecipeData().getRecipe(userId, recipeId);
    if (!recipe) {
      return Response.json({ error: "Recipe not found." }, { status: 404 });
    }

    const mealPlanData = new MealPlanData();
    const plan = await mealPlanData.getMealPlan(userId, weekStartDate);
    const day = placeRecipe(plan?.days.find((d) => d.date === date), date, body.mealType as MealType, recipe);
    await mealPlanData.upsertDay(userId, weekStartDate, day);
    return Response.json(day);
  } catch (err) {
    console.error("[POST /api/meal-plan/recipe]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}
