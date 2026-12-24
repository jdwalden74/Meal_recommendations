import { GENERATED_RECIPE_SCHEMA } from "@/lib/generatedRecipeSchema";
import { GeneratedRecipe, Meal, UserPreferences } from "@/lib/interfaces";
import { chat, LlmMessage } from "@/lib/llm";
import { US_UNITS, validateGeneratedRecipe } from "@/lib/validation";

// "Get recipe" generation (docs/design/recipes-and-cook-mode.md §3.3 and §5). A bad reply gets
// one retry with its errors fed back, so one request costs at most two LLM calls.

const MAX_LLM_CALLS = 2;
const CODE_FENCE = /^```(?:json)?\s*|\s*```$/gi;

/** The meal name as stored on generated recipes, so "Chicken  Curry " reuses "chicken curry". */
export function recipeNameKey(mealName: string): string {
  return mealName.trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildRecipePrompt(meal: Meal, servings: number, preferences: UserPreferences | null): string {
  const { calories, protein, carbs, fat } = meal.nutrition;
  const lines = [`Write a recipe for this planned ${meal.type}: ${meal.name}.`];
  if (meal.description) lines.push(`Description: ${meal.description}`);
  if (meal.ingredients?.length) lines.push(`Planned ingredients: ${meal.ingredients.join(", ")}`);
  lines.push(
    `Planned nutrition per serving: ${calories} kcal, ${protein} g protein, ${carbs} g carbs, ${fat} g fat.`,
    `Servings: ${servings}. Ingredient amounts are for all ${servings} servings; macros are per serving.`,
    "",
    "## HARD CONSTRAINTS",
    ...(preferences?.allergies ?? []).map((allergy) => `- NEVER include ${allergy} under any circumstances.`),
    ...(preferences?.dislikedIngredients ?? []).map((disliked) => `- Do not use ${disliked}.`),
    ...(preferences?.dietaryRestrictions ?? []).map((restriction) => `- The recipe must be ${restriction}.`)
  );
  if (preferences?.maxCookTimeMinutes) {
    lines.push(`- Total time at most ${preferences.maxCookTimeMinutes} minutes.`);
  }
  lines.push(
    "",
    "## Format",
    `- US units only: ${US_UNITS.filter((unit) => unit !== "").join(", ")}, or "" for a count (e.g. 2 eggs).`,
    "- One action per step. Give a step timerSeconds and a short timerLabel only for passive waiting " +
      "(simmering, baking, resting), never for active work like chopping.",
    "- Reply with only a JSON object matching this JSON Schema, and no other text:",
    JSON.stringify(GENERATED_RECIPE_SCHEMA)
  );
  return lines.join("\n");
}

function parseReply(reply: string): unknown {
  try {
    return JSON.parse(reply.trim().replace(CODE_FENCE, ""));
  } catch {
    return undefined; // reported by the validator as "recipe must be a JSON object"
  }
}

/** A validated recipe for the meal, or null when the LLM's replies still fail validation. */
export async function generateRecipe(
  meal: Meal,
  servings: number,
  preferences: UserPreferences | null
): Promise<GeneratedRecipe | null> {
  const avoidIngredients = [...(preferences?.allergies ?? []), ...(preferences?.dislikedIngredients ?? [])];
  const messages: LlmMessage[] = [{ role: "user", content: buildRecipePrompt(meal, servings, preferences) }];

  for (let call = 1; ; call++) {
    const reply = await chat(messages);
    const result = validateGeneratedRecipe(parseReply(reply), avoidIngredients);
    if (result.ok) return result.recipe;
    if (call === MAX_LLM_CALLS) return null;

    messages.push(
      { role: "model", content: reply },
      {
        role: "user",
        content: `Your last answer had these problems:\n- ${result.errors.join("\n- ")}\n` +
          "Reply again with only the corrected JSON object.",
      }
    );
  }
}
