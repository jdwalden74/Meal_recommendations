import { RecipeData } from "@/lib/datalayer";
import type { Recipe } from "@/lib/interfaces";
import { isInMyCookbook } from "@/lib/recipeViews";
import { isInRange } from "@/lib/stats/dateRange";
import type { Stat, StatValue, StatsContext, StatsDataSource } from "@/lib/stats/types";

// Cookbook stats for Wrapped (docs/design/wrapped.md §3). Recipes only record when they were last
// cooked, and each cook overwrites it, so the cooked stat counts recipes whose latest cook is in the
// range: a recipe cooked in the range and again later drops out of it (past periods undercount).

const SOURCE_ID = "cookbook";
const TOP_TAGS = 5;

export const cookbookSource: StatsDataSource<Recipe> = {
  id: SOURCE_ID,
  label: "Cookbook",
  load: ({ userId, range }: StatsContext) => new RecipeData().getRecipesInRange(userId, range.from, range.to),
  compute: computeCookbookStats,
};

/**
 * Stats on recipes created in the range that are in the cookbook (generated recipes once saved to
 * it, like "Mine"; favourites as they are now) and on recipes last cooked in the range (any recipe).
 * Stats with nothing to count are left out.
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
      stat("favourites", "New recipes you've favourited", { kind: "number", value: favourites, unit: "recipes" }, added.length)
    );
    const tags = topTags(added);
    if (tags.length > 0) stats.push(stat("topTags", "Top tags", { kind: "ranking", items: tags }, added.length));
  }
  if (cooked.length > 0) {
    const value: StatValue = { kind: "number", value: cooked.length, unit: "recipes" };
    stats.push(stat("recipesLastCooked", "Recipes last cooked in this period", value, cooked.length));
  }
  return stats;
}

/** The tags on the most recipes, most first (ties in first-seen order); tags match ignoring case, blanks skipped. */
function topTags(recipes: Recipe[]): { label: string; value: number }[] {
  const counts = new Map<string, { label: string; value: number }>();
  for (const recipe of recipes) {
    const keys = new Map(recipe.tags.map((tag) => [tag.trim().toLowerCase(), tag.trim()]));
    for (const [key, label] of keys) {
      if (!key) continue;
      const entry = counts.get(key) ?? { label, value: 0 };
      entry.value++;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.value - a.value).slice(0, TOP_TAGS);
}
