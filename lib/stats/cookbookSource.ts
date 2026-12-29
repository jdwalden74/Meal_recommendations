import { RecipeData } from "@/lib/datalayer";
import type { Recipe } from "@/lib/interfaces";
import { isInMyCookbook } from "@/lib/recipeViews";
import { isInRange } from "@/lib/stats/dateRange";
import type { Stat, StatValue, StatsContext, StatsDataSource } from "@/lib/stats/types";

// Cookbook stats for Wrapped (docs/design/wrapped.md §3). Recipes only record when they were last
// cooked, so "cooked" counts recipes cooked at least once in the range, not how often.

const SOURCE_ID = "cookbook";
const TOP_TAGS = 5;

export const cookbookSource: StatsDataSource<Recipe> = {
  id: SOURCE_ID,
  label: "Cookbook",
  load: ({ userId, range }: StatsContext) => new RecipeData().getRecipesInRange(userId, range.from, range.to),
  compute: computeCookbookStats,
};

/**
 * Stats on recipes added to the cookbook in the range (generated recipes once saved to it, like
 * "Mine") and on recipes cooked in the range (any recipe). Each group is left out when empty.
 */
export function computeCookbookStats(recipes: Recipe[], { range }: StatsContext): Stat[] {
  const stat = (id: string, title: string, value: StatValue, sampleSize: number): Stat => ({
    id: `${SOURCE_ID}.${id}`,
    sourceId: SOURCE_ID,
    title,
    value,
    sampleSize,
  });
  const added = recipes.filter((recipe) => isInMyCookbook(recipe) && isInRange(recipe.createdAt, range));
  const cooked = recipes.filter((recipe) => isInRange(recipe.lastCooked, range));
  const stats: Stat[] = [];

  if (added.length > 0) {
    const favourites = added.filter((recipe) => recipe.isFavorite).length;
    stats.push(
      stat("recipesAdded", "Recipes added", { kind: "number", value: added.length, unit: "recipes" }, added.length),
      stat("favourites", "New favourites", { kind: "number", value: favourites, unit: "recipes" }, added.length),
      stat("topTags", "Top tags", { kind: "ranking", items: topTags(added) }, added.length)
    );
  }
  if (cooked.length > 0) {
    stats.push(stat("recipesCooked", "Recipes cooked", { kind: "number", value: cooked.length, unit: "recipes" }, cooked.length));
  }
  return stats;
}

/** The most used tags, most recipes first (ties in first-seen order); tags match ignoring case. */
function topTags(recipes: Recipe[]): { label: string; value: number }[] {
  const counts = new Map<string, { label: string; value: number }>();
  for (const tag of recipes.flatMap((recipe) => recipe.tags)) {
    const key = tag.trim().toLowerCase();
    const entry = counts.get(key) ?? { label: tag.trim(), value: 0 };
    entry.value++;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => b.value - a.value).slice(0, TOP_TAGS);
}
