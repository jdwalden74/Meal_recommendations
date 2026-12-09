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
