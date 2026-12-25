import { NextResponse } from "next/server";
import { MealPlanData, RecipeData, UserPreferencesData } from "@/lib/datalayer";
import { DayMeals, MealType, Recipe } from "@/lib/interfaces";
import { generateRecipe, recipeNameKey } from "@/lib/recipeGeneration";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { DEFAULT_SERVINGS, validateRecipeGeneration } from "@/lib/validation";

// ─── POST /api/recipes/generate ────────────────────────────────────────────────
// Called only by the "Get recipe" button on a planned meal (James, 2026-12-12).
// Body: { weekStartDate: string; date: string; mealType: MealType; newVersion?: boolean }
// Unless newVersion is true, returns the meal's linked recipe if it still exists, or else reuses
// the user's last generated recipe for a meal of the same name. Otherwise saves a new one as
// source "generated" and links it to the meal by recipeId.
// Returns { recipe, day }.

const DAILY_GENERATION_LIMIT = 30;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** Emails in RECIPE_UNLIMITED_EMAILS (comma-separated) skip the daily limit, for James's testing. */
function hasUnlimitedGenerations(email: string): boolean {
  const emails = (process.env.RECIPE_UNLIMITED_EMAILS ?? "").split(",").map((entry) => entry.trim().toLowerCase());
  return emails.includes(email.toLowerCase());
}

type MealSlot = { weekStartDate: string; date: string; mealType: MealType };

/** The slot's day and its first meal of that type in the user's plan, or null when there is none. */
async function findPlannedMeal(mealPlanData: MealPlanData, userId: string, slot: MealSlot) {
  const plan = await mealPlanData.getMealPlan(userId, slot.weekStartDate);
  const day = plan?.days.find((d) => d.date === slot.date);
  const meal = day?.meals.find((m) => m.type === slot.mealType);
  return day && meal ? { day, meal } : null;
}

export async function POST(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await readJsonObject(request);
    if (body instanceof NextResponse) return body;

    const error = validateRecipeGeneration(body);
    if (error) return Response.json({ error }, { status: 400 });

    const weekStartDate = body.weekStartDate as string;
    const slot = { weekStartDate, date: body.date as string, mealType: body.mealType as MealType };
    const mealPlanData = new MealPlanData();
    const planned = await findPlannedMeal(mealPlanData, userId, slot);
    if (!planned) {
      return Response.json({ error: "Meal not found." }, { status: 404 });
    }

    const recipeData = new RecipeData();
    if (!body.newVersion && planned.meal.recipeId) {
      const [linked] = await recipeData.getRecipesByIds(userId, [planned.meal.recipeId]);
      if (linked) return Response.json({ recipe: linked, day: planned.day });
    }

    const nameKey = recipeNameKey(planned.meal.name);
    let recipe: Omit<Recipe, "createdAt" | "updatedAt"> | null = null;
    if (!body.newVersion) {
      const previous = await recipeData.findGeneratedByName(userId, nameKey);
      // A meal planned for its own number of people reuses only a recipe made for that many.
      const { servings } = planned.meal;
      if (servings === undefined || previous?.servings === servings) recipe = previous;
    }

    if (!recipe) {
      const atLimit =
        !hasUnlimitedGenerations(userId) &&
        (await recipeData.countGeneratedSince(userId, new Date(Date.now() - ONE_DAY_MS))) >= DAILY_GENERATION_LIMIT;
      if (atLimit) {
        return Response.json(
          { error: `You can generate up to ${DAILY_GENERATION_LIMIT} recipes a day. Try again tomorrow.` },
          { status: 429 }
        );
      }

      const preferences = await new UserPreferencesData().getPreferences(userId);
      const servings = planned.meal.servings ?? preferences?.defaultServings ?? DEFAULT_SERVINGS;
      const generated = await generateRecipe(planned.meal, servings, preferences);
      if (!generated) {
        return Response.json({ error: "Couldn't create a recipe for this meal. Try again." }, { status: 502 });
      }

      const newRecipe = { ...generated, userId, isFavorite: false, source: "generated" as const, nameKey };
      const { insertedId } = await recipeData.createRecipe(newRecipe);
      recipe = { ...newRecipe, _id: insertedId };
    }

    // Read the day again: generating takes seconds, and the plan may have changed meanwhile.
    const current = await findPlannedMeal(mealPlanData, userId, slot);
    if (!current || recipeNameKey(current.meal.name) !== nameKey) {
      return Response.json(
        { error: "This meal changed while its recipe was being made. Try again.", recipe },
        { status: 409 }
      );
    }

    // The meal keeps its own fields; under F5 linking it shows the recipe's name and macros.
    const recipeId = String(recipe._id);
    const { day, meal } = current;
    const linkedDay: DayMeals = { ...day, meals: day.meals.map((m) => (m === meal ? { ...m, recipeId } : m)) };
    await mealPlanData.upsertDay(userId, weekStartDate, linkedDay);
    return Response.json({ recipe, day: linkedDay });
  } catch (err) {
    console.error("[POST /api/recipes/generate]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}
