import type { LlmAction, MealType } from "@/lib/interfaces";

// ─── Meal-action validator ─────────────────────────────────────────────────────
// Moved unchanged from app/api/llm/route.ts.

const MEAL_TYPES = new Set<MealType>(["breakfast", "lunch", "dinner", "snack"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidLlmAction(value: unknown): value is LlmAction {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;

  if (!ISO_DATE_RE.test(obj.date as string)) return false;

  if (obj.action === "clear_meal") {
    return MEAL_TYPES.has(obj.mealType as MealType);
  }

  if (obj.action === "set_meal") {
    const meal = obj.meal as Record<string, unknown> | undefined;
    if (!meal || typeof meal !== "object") return false;
    return (
      typeof meal.id === "string" &&
      typeof meal.name === "string" && meal.name.trim() !== "" &&
      MEAL_TYPES.has(meal.type as MealType) &&
      typeof meal.time === "string" &&
      typeof meal.image === "string" &&
      meal.nutrition !== null &&
      typeof meal.nutrition === "object" &&
      typeof (meal.nutrition as Record<string, unknown>).calories === "number" &&
      typeof (meal.nutrition as Record<string, unknown>).protein === "number" &&
      typeof (meal.nutrition as Record<string, unknown>).carbs === "number" &&
      typeof (meal.nutrition as Record<string, unknown>).fat === "number"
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
