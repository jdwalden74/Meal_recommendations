import { MealType, Recipe } from "@/lib/interfaces";
import { mealSlot } from "@/lib/mealPlanRecipes";

// Browser-side calls for a planned meal's recipe ("Get recipe" and "Cook" on the calendar).

const GENERATE_FAILED = "Couldn't get a recipe for this meal. Please try again.";

export type RecipeResult = { ok: true; recipe: Recipe } | { ok: false; error: string };

/** Asks POST /api/recipes/generate for the meal's recipe (linked, reused or newly generated). */
export async function requestMealRecipe(date: string, mealType: MealType): Promise<RecipeResult> {
  try {
    const res = await fetch("/api/recipes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mealSlot(date, mealType)),
    });
    const body = await res.json();
    return res.ok ? { ok: true, recipe: body.recipe } : { ok: false, error: body.error ?? GENERATE_FAILED };
  } catch {
    return { ok: false, error: GENERATE_FAILED };
  }
}

/** The user's recipe with this id, or null when it can't be loaded. */
export async function fetchRecipe(recipeId: string): Promise<Recipe | null> {
  try {
    const res = await fetch(`/api/cookbook/${recipeId}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Records that the recipe was cooked now. Returns whether it was saved. */
export async function saveLastCooked(recipeId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/cookbook/${recipeId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastCooked: new Date().toISOString() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
