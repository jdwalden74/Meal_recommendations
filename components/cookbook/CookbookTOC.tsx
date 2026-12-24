"use client";
import { useRef, useState } from "react";
import { Search, Heart, Plus, Tag } from "lucide-react";
import Link from "next/link";
import { Recipe, RecipeView } from "@/lib/interfaces";
import { fetchRecipes } from "@/lib/recipeClient";
import { RECIPE_VIEWS } from "@/lib/recipeViews";
import { RecipeCard } from "./RecipeCard";
import { cn } from "@/lib/utils";

interface CookbookTOCProps {
  initialRecipes: Recipe[]; // the "mine" view
}

const VIEW_LABELS: Record<RecipeView, string> = { all: "All", mine: "Mine", generated: "Generated" };

export function CookbookTOC({ initialRecipes }: CookbookTOCProps) {
  const [recipes, setRecipes] = useState<Recipe[]>(initialRecipes);
  const [search, setSearch] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [view, setView] = useState<RecipeView>("mine");
  const [viewError, setViewError] = useState(false);
  const requestedView = useRef<RecipeView>("mine");

  // Collect all unique tags
  const allTags = Array.from(new Set(recipes.flatMap((r) => r.tags))).sort();

  // Search, favorites and tags filter the loaded view in the browser.
  const filtered = recipes.filter((r) => {
    if (favoritesOnly && !r.isFavorite) return false;
    if (activeTag && !r.tags.includes(activeTag)) return false;
    if (search && !r.title.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  async function changeView(next: RecipeView) {
    setView(next);
    setActiveTag(null); // the next view may not have this tag, which would leave it stuck on
    requestedView.current = next;
    const loaded = await fetchRecipes(next);
    if (requestedView.current !== next) return; // a later tap won; its response decides
    setViewError(loaded === null);
    if (loaded) setRecipes(loaded);
  }

  async function toggleFavorite(id: string, current: boolean) {
    await fetch(`/api/cookbook/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFavorite: !current }),
    });
    setRecipes((prev) =>
      prev.map((r) => (String(r._id) === id ? { ...r, isFavorite: !current } : r))
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Search + controls */}
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="search"
            placeholder="Search recipes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {RECIPE_VIEWS.map((option) => (
            <button
              key={option}
              onClick={() => changeView(option)}
              aria-pressed={view === option}
              className={cn(
                "flex-shrink-0 text-xs px-3 py-1.5 rounded-full border transition-colors",
                view === option
                  ? "bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900"
                  : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-400"
              )}
            >
              {VIEW_LABELS[option]}
            </button>
          ))}

          <button
            onClick={() => setFavoritesOnly((v) => !v)}
            className={cn(
              "flex-shrink-0 flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors",
              favoritesOnly
                ? "bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-700 text-red-500"
                : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-red-300"
            )}
          >
            <Heart className="w-3.5 h-3.5" fill={favoritesOnly ? "currentColor" : "none"} />
            Favorites
          </button>

          {allTags.map((tag) => (
            <button
              key={tag}
              onClick={() => setActiveTag(activeTag === tag ? null : tag)}
              className={cn(
                "flex-shrink-0 flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors",
                activeTag === tag
                  ? "bg-emerald-50 dark:bg-emerald-900/30 border-emerald-400 text-emerald-600 dark:text-emerald-400"
                  : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-300"
              )}
            >
              <Tag className="w-3 h-3" />
              {tag}
            </button>
          ))}
        </div>
      </div>

      {viewError && <p className="text-sm text-red-600 dark:text-red-400">Couldn&apos;t load those recipes. Please try again.</p>}

      {/* Recipe grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-slate-400 dark:text-slate-500 text-sm">
            {recipes.length === 0 && view === "mine" ? "Your cookbook is empty." : "No recipes match your filters."}
          </p>
          {recipes.length === 0 && view === "mine" && (
            <Link
              href="/cookbook/new"
              className="flex items-center gap-2 text-sm font-medium text-white bg-emerald-500 hover:bg-emerald-600 px-4 py-2 rounded-full transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add your first recipe
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {filtered.map((recipe) => (
            <RecipeCard key={String(recipe._id)} recipe={recipe} onToggleFavorite={toggleFavorite} />
          ))}
        </div>
      )}
    </div>
  );
}
