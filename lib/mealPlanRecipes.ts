import { format, parseISO, startOfWeek } from "date-fns";
import { DayMeals, Meal, MealPlan, MealType, Recipe } from "@/lib/interfaces";

// Meals linked to a cookbook recipe by `recipeId` (decided by James, 2026-12-11): the plan
// shows the recipe's current name and macros, so editing the recipe updates the calendar.

/** Ids of every recipe linked from a meal in these plans, without duplicates. */
export function linkedRecipeIds(plans: MealPlan[]): string[] {
  const ids = plans.flatMap((plan) => plan.days.flatMap((day) => day.meals.map((meal) => meal.recipeId)));
  return [...new Set(ids.filter((id): id is string => id !== undefined))];
}

/**
 * The plan with each linked meal showing its recipe's current name and macros. A meal whose
 * recipe was deleted keeps the values copied when it was added and loses the link.
 */
export function withLinkedRecipes(plan: MealPlan, recipes: Recipe[]): MealPlan {
  const recipesById = new Map(recipes.map((recipe) => [String(recipe._id), recipe]));
  return {
    ...plan,
    days: plan.days.map((day) => ({ ...day, meals: day.meals.map((meal) => linkMeal(meal, recipesById)) })),
  };
}

function linkMeal(meal: Meal, recipesById: Map<string, Recipe>): Meal {
  if (meal.recipeId === undefined) return meal;
  const recipe = recipesById.get(meal.recipeId);
  if (recipe) return { ...meal, name: recipe.title, nutrition: recipe.macros };

  const unlinked = { ...meal };
  delete unlinked.recipeId;
  return unlinked;
}

/**
 * The day with the recipe in its `type` slot: it replaces the day's first meal of that type
 * (keeping that meal's id and time), or is added when there is none. A missing day is created.
 */
export function placeRecipe(day: DayMeals | undefined, date: string, type: MealType, recipe: Recipe): DayMeals {
  const current: DayMeals = day ?? { date, status: "planned", meals: [] };
  const slot = current.meals.findIndex((meal) => meal.type === type);
  const meals =
    slot === -1
      ? [...current.meals, mealFromRecipe(recipe, type)]
      : current.meals.map((meal, i) => (i === slot ? mealFromRecipe(recipe, type, meal) : meal));
  return { ...current, meals };
}

function mealFromRecipe(recipe: Recipe, type: MealType, replacing?: Meal): Meal {
  return {
    id: replacing?.id ?? crypto.randomUUID(),
    name: recipe.title,
    type,
    time: replacing?.time ?? "",
    image: recipe.photoUrl ?? "",
    nutrition: recipe.macros,
    recipeId: String(recipe._id),
  };
}

/**
 * The `{ weekStartDate, date, mealType }` naming a day's meal slot. Weeks start on Sunday, like
 * the calendar's (date-fns `startOfWeek` default).
 */
export function mealSlot(date: string, mealType: MealType) {
  const weekStartDate = format(startOfWeek(parseISO(date)), "yyyy-MM-dd");
  return { weekStartDate, date, mealType };
}

/** The POST /api/meal-plan/recipe body that puts a recipe into a day's meal slot. */
export function recipePlacement(recipeId: string, date: string, mealType: MealType) {
  return { recipeId, ...mealSlot(date, mealType) };
}

type MealLike = { id: string; type: string };

/**
 * Whether the meal is its day's first of its type. Recipe generation addresses a meal by
 * date and type, so only that meal can get one.
 */
export function isFirstOfType(dayMeals: MealLike[], meal: MealLike): boolean {
  return dayMeals.find((m) => m.type === meal.type)?.id === meal.id;
}

/** The meal with the recipe linked, if it is the meal with that id; otherwise unchanged. */
export function withRecipeId<T extends MealLike>(meal: T | null, mealId: string, recipeId: string): T | null {
  return meal?.id === mealId ? { ...meal, recipeId } : meal;
}
