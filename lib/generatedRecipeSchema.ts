import { US_UNITS } from "@/lib/validation";

// JSON Schema for the "Get recipe" reply (shape of GeneratedRecipe), sent to the LLM as its
// structured-output format. It holds types, required fields and the unit list only: providers
// don't reliably enforce lengths and ranges, so validateGeneratedRecipe() checks those.

const numberField = { type: "number" } as const;
const integerField = { type: "integer" } as const;
const textField = { type: "string" } as const;

function objectOf<P extends Record<string, object>>(properties: P, required: string[] = Object.keys(properties)) {
  return { type: "object", properties, required, additionalProperties: false } as const;
}

export const GENERATED_RECIPE_SCHEMA = objectOf({
  title: textField,
  servings: integerField,
  ingredients: {
    type: "array",
    items: objectOf({ name: textField, amount: numberField, unit: { type: "string", enum: US_UNITS } }),
  },
  steps: {
    type: "array",
    items: objectOf({ text: textField, timerSeconds: integerField, timerLabel: textField }, ["text"]),
  },
  macros: objectOf(
    {
      calories: numberField,
      protein: numberField,
      carbs: numberField,
      fat: numberField,
      fiber: numberField,
      sodium: numberField,
    },
    ["calories", "protein", "carbs", "fat"]
  ),
  totalTimeMinutes: integerField,
  tags: { type: "array", items: textField },
});
