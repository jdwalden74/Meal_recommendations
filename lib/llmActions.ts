import type { LlmAction, MealType } from "@/lib/interfaces";
import { isChatIngredientList } from "@/lib/mealIngredients";
import { isServingCount, isValidIsoDate, VALID_MEAL_TYPES, validateMeal } from "@/lib/validation";

// ─── Meal-action validator ─────────────────────────────────────────────────────

const SET_MEAL_FIELDS = new Set(["action", "date", "meal"]);
const CLEAR_MEAL_FIELDS = new Set(["action", "date", "mealType"]);
const SET_PREFERENCE_FIELDS = new Set(["action", "defaultServings"]);

function hasOnlyFields(obj: object, allowed: Set<string>): boolean {
  return Object.keys(obj).every((key) => allowed.has(key));
}

/** Rejects actions with fields outside the LlmAction contract (e.g. an injected userId). */
export function isValidLlmAction(value: unknown): value is LlmAction {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;

  if (obj.action === "set_preference") {
    return hasOnlyFields(obj, SET_PREFERENCE_FIELDS) && isServingCount(obj.defaultServings);
  }

  if (!isValidIsoDate(obj.date)) return false;

  if (obj.action === "clear_meal") {
    return hasOnlyFields(obj, CLEAR_MEAL_FIELDS) && VALID_MEAL_TYPES.includes(obj.mealType as MealType);
  }

  if (obj.action === "set_meal") {
    const meal = obj.meal as Record<string, unknown> | undefined;
    return (
      hasOnlyFields(obj, SET_MEAL_FIELDS) &&
      validateMeal(meal) &&
      meal.name.trim() !== "" &&
      isChatIngredientList(meal.ingredients)
    );
  }

  return false;
}

/**
 * Extracts all <meal_action> blocks from the LLM reply, validates each against
 * LlmAction, logs malformed ones, and returns the count of valid actions.
 */
export function parseAndValidateMealActions(reply: string): number {
  let validCount = 0;

  for (const match of reply.matchAll(/<meal_action>([\s\S]*?)<\/meal_action>/g)) {
    const raw = match[1].trim();
    let parsed: unknown;

    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      console.warn("[POST /api/llm] malformed <meal_action> — JSON parse failed", {
        error: (err as Error).message,
        raw,
      });
      continue;
    }

    if (isValidLlmAction(parsed)) {
      validCount++;
    } else {
      console.warn("[POST /api/llm] malformed <meal_action> — failed LlmAction validation", {
        raw,
      });
    }
  }

  return validCount;
}
