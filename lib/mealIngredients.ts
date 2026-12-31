import type { ChatMeal, Meal, RecipeIngredient } from "@/lib/interfaces";
import { isUsIngredientList } from "@/lib/validation";

// The meal chat writes ingredients as { name, amount, unit } (B2). Older replies, and meals typed in
// by hand, have plain names. A planned meal keeps readable text in `ingredients` (what the calendar
// shows and edits) and, when known, the structured list in `ingredientAmounts` (what the grocery
// basket uses).

/** Whether a chat meal's ingredients are absent, all plain names, or all valid structured ones. */
export function isChatIngredientList(value: unknown): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value)) return false;
  return value.every((item) => typeof item === "string") || isUsIngredientList(value);
}

/** "2 cup rice", "3 eggs": the amount, the unit if any, then the name. */
export function ingredientLabel({ name, amount, unit }: RecipeIngredient): string {
  return [String(amount), unit, name].filter(Boolean).join(" ");
}

/** A validated chat meal as stored in the plan, with the given id. */
export function toPlannedMeal(meal: ChatMeal, id: string): Meal {
  const { ingredients, ...rest } = meal;
  if (!ingredients?.length || typeof ingredients[0] === "string") {
    return { ...rest, id, ...(ingredients && { ingredients: ingredients as string[] }) };
  }
  const amounts = ingredients as RecipeIngredient[];
  return { ...rest, id, ingredients: amounts.map(ingredientLabel), ingredientAmounts: amounts };
}

/**
 * A meal after its ingredient text was edited by hand. The structured amounts only describe the
 * text they came with, so they are dropped once the text changes.
 */
export function withEditedIngredients<T extends Pick<Meal, "ingredients" | "ingredientAmounts">>(
  meal: T,
  ingredients: string[]
): T {
  const unchanged =
    ingredients.length === (meal.ingredients ?? []).length &&
    ingredients.every((text, i) => text === meal.ingredients?.[i]);
  const edited = { ...meal, ingredients };
  if (!unchanged) delete edited.ingredientAmounts;
  return edited;
}
