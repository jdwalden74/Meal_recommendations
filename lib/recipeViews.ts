import { Recipe, RecipeView } from "@/lib/interfaces";

// The cookbook's views (James, 2026-12-12): generated recipes stay out of "mine" until saved to it.
// isInMyCookbook and MY_COOKBOOK_FILTER are the same rule, in code and as a MongoDB filter.

export const RECIPE_VIEWS: RecipeView[] = ["all", "mine", "generated"];

export const MY_COOKBOOK_FILTER = { $or: [{ source: { $ne: "generated" } }, { savedToCookbook: true }] };

export function isInMyCookbook(recipe: Pick<Recipe, "source" | "savedToCookbook">): boolean {
  return recipe.source !== "generated" || recipe.savedToCookbook === true;
}
