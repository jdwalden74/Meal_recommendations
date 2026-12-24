"use client";

import { useState } from "react";
import { ChefHat, Loader2, Sparkles } from "lucide-react";
import { CookMode } from "@/components/cookbook/CookMode";
import { Recipe } from "@/lib/interfaces";
import { fetchRecipe, requestMealRecipe, saveLastCooked } from "@/lib/recipeClient";
import { normalizeSteps } from "@/lib/recipeSteps";
import { Meal } from "./types";

interface MealRecipeActionsProps {
  meal: Meal;
  date: string; // YYYY-MM-DD of the meal's day
  canGetRecipe: boolean; // false for a second meal of the same type that day, which the API can't address
  onRecipeLinked: (recipeId: string) => void;
}

const buttonClass =
  "w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-sm transition-colors " +
  "bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60";

/**
 * "Get recipe" for a planned meal without one (generated only on this tap, James 2026-12-12),
 * and "Cook" once the meal is linked to a recipe, opening cook mode.
 */
export function MealRecipeActions({ meal, date, canGetRecipe, onRecipeLinked }: MealRecipeActionsProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooking, setCooking] = useState<Recipe | null>(null);

  async function getRecipe() {
    setLoading(true);
    setError(null);
    const result = await requestMealRecipe(date, meal.type);
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onRecipeLinked(String(result.recipe._id));
  }

  async function cook(recipeId: string) {
    setLoading(true);
    setError(null);
    const recipe = await fetchRecipe(recipeId);
    setLoading(false);
    if (recipe) setCooking(recipe);
    else setError("Couldn't load the recipe. Please try again.");
  }

  async function markCooked(recipeId: string) {
    if (!(await saveLastCooked(recipeId))) alert("Couldn't save that you cooked this. Please try again.");
  }

  const { recipeId } = meal;
  return (
    <div className="space-y-2">
      {recipeId ? (
        <button onClick={() => cook(recipeId)} disabled={loading} className={buttonClass}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChefHat className="w-4 h-4" />}
          Cook
        </button>
      ) : canGetRecipe ? (
        <button onClick={getRecipe} disabled={loading} className={buttonClass}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {loading ? "Writing your recipe…" : "Get recipe"}
        </button>
      ) : null}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {cooking && (
        <CookMode
          recipeId={String(cooking._id)}
          title={cooking.title}
          steps={normalizeSteps(cooking.steps)}
          onClose={() => setCooking(null)}
          onMarkCooked={() => markCooked(String(cooking._id))}
        />
      )}
    </div>
  );
}
