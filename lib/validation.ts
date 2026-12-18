import { DayMeals, Meal, MealStatus, MealType, NutritionalInfo } from "@/lib/interfaces";

// ─── Meal-plan validators ──────────────────────────────────────────────────────
// Moved unchanged from app/api/meal-plan/route.ts.

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const VALID_STATUSES: MealStatus[] = ["planned", "in-progress", "none"];

export function isValidIsoDate(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE_REGEX.test(value);
}

export function validateNutrition(n: unknown): n is NutritionalInfo {
  if (typeof n !== "object" || n === null) return false;
  const obj = n as Record<string, unknown>;
  return (
    typeof obj.calories === "number" &&
    typeof obj.protein === "number" &&
    typeof obj.carbs === "number" &&
    typeof obj.fat === "number"
  );
}

export function validateMeal(m: unknown): m is Meal {
  if (typeof m !== "object" || m === null) return false;
  const obj = m as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    typeof obj.name === "string" &&
    VALID_MEAL_TYPES.includes(obj.type as MealType) &&
    typeof obj.time === "string" &&
    typeof obj.image === "string" &&
    validateNutrition(obj.nutrition)
  );
}

export function validateDayMeals(d: unknown): d is DayMeals {
  if (typeof d !== "object" || d === null) return false;
  const obj = d as Record<string, unknown>;
  return (
    isValidIsoDate(obj.date) &&
    VALID_STATUSES.includes(obj.status as MealStatus) &&
    Array.isArray(obj.meals) &&
    obj.meals.every(validateMeal)
  );
}

// ─── Cookbook + shopping-list validators ───────────────────────────────────────
// Each returns the first error message, or null when the body is valid.

export const MAX_NAME_LENGTH = 200; // titles, list names, ingredient and item names
export const MAX_TEXT_LENGTH = 5_000; // notes, each step
export const MAX_LABEL_LENGTH = 50; // units, tags
export const MAX_URL_LENGTH = 2_000;
export const MAX_LIST_ITEMS = 200; // ingredients, steps, tags, shopping-list items

type FieldRule = (value: unknown) => string | null;

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

function isIngredient(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const { name, amount, unit } = value as Record<string, unknown>;
  return (
    isText(name, MAX_NAME_LENGTH) &&
    typeof amount === "number" &&
    Number.isFinite(amount) &&
    amount >= 0 &&
    isText(unit, MAX_LABEL_LENGTH)
  );
}

function isShoppingListItem(value: unknown): boolean {
  if (!isIngredient(value)) return false;
  const { checked, recipeId } = value as Record<string, unknown>;
  return typeof checked === "boolean" && (recipeId === undefined || typeof recipeId === "string");
}

function nameRule(field: string): FieldRule {
  return (value) => {
    if (typeof value !== "string" || value.trim() === "") return `${field} is required`;
    return value.length > MAX_NAME_LENGTH ? `${field} must be at most ${MAX_NAME_LENGTH} characters` : null;
  };
}

function listRule(field: string, isItem: (value: unknown) => boolean, itemShape: string): FieldRule {
  return (value) => {
    if (!Array.isArray(value)) return `${field} must be an array`;
    if (value.length > MAX_LIST_ITEMS) return `${field} must have at most ${MAX_LIST_ITEMS} items`;
    return value.every(isItem) ? null : `each of ${field} must be ${itemShape}`;
  };
}

function textRule(field: string, maxLength: number): FieldRule {
  return (value) => (isText(value, maxLength) ? null : `${field} must be text of at most ${maxLength} characters`);
}

const RECIPE_RULES: Record<string, FieldRule> = {
  title: nameRule("title"),
  ingredients: listRule("ingredients", isIngredient, "{ name, amount ≥ 0, unit }"),
  steps: listRule("steps", (step) => isText(step, MAX_TEXT_LENGTH), `text of at most ${MAX_TEXT_LENGTH} characters`),
  servings: (value) => (typeof value === "number" && value >= 1 ? null : "servings must be a positive number"),
  macros: (value) =>
    validateNutrition(value) ? null : "macros must include calories, protein, carbs, and fat",
  tags: listRule("tags", (tag) => isText(tag, MAX_LABEL_LENGTH), `text of at most ${MAX_LABEL_LENGTH} characters`),
  notes: textRule("notes", MAX_TEXT_LENGTH),
  photoUrl: textRule("photoUrl", MAX_URL_LENGTH),
  isFavorite: (value) => (typeof value === "boolean" ? null : "isFavorite must be true or false"),
};
const REQUIRED_RECIPE_FIELDS = ["title", "ingredients", "steps", "servings", "macros"];

const SHOPPING_LIST_RULES: Record<string, FieldRule> = {
  name: nameRule("name"),
  items: listRule("items", isShoppingListItem, "{ name, amount ≥ 0, unit, checked }"),
};

/** Checks required fields always, and optional fields only when present. */
function firstError(
  body: Record<string, unknown>,
  rules: Record<string, FieldRule>,
  requiredFields: string[] = []
): string | null {
  for (const [field, rule] of Object.entries(rules)) {
    if (!(field in body) && !requiredFields.includes(field)) continue;
    const error = rule(body[field]);
    if (error) return error;
  }
  return null;
}

export function validateNewRecipe(body: Record<string, unknown>): string | null {
  return firstError(body, RECIPE_RULES, REQUIRED_RECIPE_FIELDS);
}

export function validateRecipeUpdate(updates: Record<string, unknown>): string | null {
  return firstError(updates, RECIPE_RULES);
}

export function validateShoppingList(body: Record<string, unknown>): string | null {
  return firstError(body, SHOPPING_LIST_RULES, ["name"]);
}

export function validateShoppingListUpdate(updates: Record<string, unknown>): string | null {
  return firstError(updates, SHOPPING_LIST_RULES);
}
