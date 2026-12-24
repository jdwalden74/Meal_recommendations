import { describe, expect, it } from "vitest";
import { GENERATED_RECIPE_SCHEMA } from "@/lib/generatedRecipeSchema";
import {
  MAX_GENERATED_INGREDIENTS,
  MAX_GENERATED_STEPS,
  MAX_GENERATED_TAG_LENGTH,
  MAX_GENERATED_TAGS,
  MAX_GENERATED_TITLE_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SERVINGS,
  MAX_STEP_LENGTH,
  MAX_TIMER_LABEL_LENGTH,
  MAX_TIMER_SECONDS,
  MAX_TOTAL_TIME_MINUTES,
  MIN_TIMER_SECONDS,
  validateGeneratedRecipe,
} from "@/lib/validation";

const ingredient = (overrides: Record<string, unknown> = {}) => ({ name: "Rolled oats", amount: 0.5, unit: "cup", ...overrides });
const step = (overrides: Record<string, unknown> = {}) => ({ text: "Simmer the oats.", ...overrides });

const recipe = (overrides: Record<string, unknown> = {}) => ({
  title: "Overnight oats",
  servings: 1,
  ingredients: [ingredient()],
  steps: [step({ timerSeconds: 300, timerLabel: "Simmer oats" })],
  macros: { calories: 350, protein: 12, carbs: 55, fat: 8 },
  totalTimeMinutes: 10,
  tags: ["breakfast"],
  ...overrides,
});

const times = <T>(count: number, make: () => T) => Array.from({ length: count }, make);

describe("validateGeneratedRecipe", () => {
  it("accepts a valid recipe and returns it unchanged", () => {
    expect(validateGeneratedRecipe(recipe(), [])).toEqual({ ok: true, recipe: recipe() });
  });

  it("drops unknown fields at every level", () => {
    const withExtras = recipe({
      id: "abc",
      ingredients: [ingredient({ brand: "Acme" })],
      steps: [step({ order: 1 })],
      macros: { calories: 350, protein: 12, carbs: 55, fat: 8, sugar: 9 },
    });

    expect(validateGeneratedRecipe(withExtras, [])).toEqual({
      ok: true,
      recipe: recipe({ steps: [step()] }),
    });
  });

  it.each([null, [], "a recipe", 42])("rejects %j, which is not an object", (value) => {
    expect(validateGeneratedRecipe(value, [])).toEqual({ ok: false, errors: ["recipe must be a JSON object"] });
  });

  it.each([
    ["title", "a long title", { title: "x".repeat(MAX_GENERATED_TITLE_LENGTH) }],
    ["servings", "the most servings", { servings: MAX_SERVINGS }],
    ["ingredients", "the most ingredients", { ingredients: times(MAX_GENERATED_INGREDIENTS, ingredient) }],
    ["ingredients", 'the unit "" for counted items', { ingredients: [ingredient({ name: "Eggs", amount: 2, unit: "" })] }],
    ["macros", "fiber and sodium", { macros: { calories: 1, protein: 0, carbs: 0, fat: 0, fiber: 3, sodium: 0 } }],
    ["steps", "the most steps", { steps: times(MAX_GENERATED_STEPS, step) }],
    ["steps", "the shortest and longest timers", { steps: [step({ timerSeconds: MIN_TIMER_SECONDS }), step({ timerSeconds: MAX_TIMER_SECONDS })] }],
    ["totalTimeMinutes", "the shortest time", { totalTimeMinutes: 1 }],
    ["totalTimeMinutes", "the longest time", { totalTimeMinutes: MAX_TOTAL_TIME_MINUTES }],
    ["tags", "no tags", { tags: [] }],
    ["tags", "the most and longest tags", { tags: times(MAX_GENERATED_TAGS, () => "x".repeat(MAX_GENERATED_TAG_LENGTH)) }],
  ])("%s: accepts %s", (_field, _case, overrides) => {
    expect(validateGeneratedRecipe(recipe(overrides), [])).toMatchObject({ ok: true });
  });

  it.each([
    ["title", "missing", { title: undefined }],
    ["title", "blank", { title: "   " }],
    ["title", "too long", { title: "x".repeat(MAX_GENERATED_TITLE_LENGTH + 1) }],
    ["servings", "zero", { servings: 0 }],
    ["servings", "too many", { servings: MAX_SERVINGS + 1 }],
    ["servings", "a fraction", { servings: 1.5 }],
    ["servings", "text", { servings: "2" }],
    ["ingredients", "empty", { ingredients: [] }],
    ["ingredients", "too many", { ingredients: times(MAX_GENERATED_INGREDIENTS + 1, ingredient) }],
    ["ingredients", "an item without a name", { ingredients: [ingredient({ name: " " })] }],
    ["ingredients", "a name that is too long", { ingredients: [ingredient({ name: "x".repeat(MAX_NAME_LENGTH + 1) })] }],
    ["ingredients", "a zero amount", { ingredients: [ingredient({ amount: 0 })] }],
    ["ingredients", "a negative amount", { ingredients: [ingredient({ amount: -1 })] }],
    ["ingredients", "a NaN amount", { ingredients: [ingredient({ amount: NaN })] }],
    ["ingredients", "an infinite amount", { ingredients: [ingredient({ amount: Infinity })] }],
    ["ingredients", "a metric unit", { ingredients: [ingredient({ unit: "g" })] }],
    ["ingredients", "no unit", { ingredients: [ingredient({ unit: undefined })] }],
    ["steps", "empty", { steps: [] }],
    ["steps", "too many", { steps: times(MAX_GENERATED_STEPS + 1, step) }],
    ["steps", "a plain-string step", { steps: ["Stir."] }],
    ["steps", "a blank step", { steps: [step({ text: "" })] }],
    ["steps", "a step that is too long", { steps: [step({ text: "x".repeat(MAX_STEP_LENGTH + 1) })] }],
    ["steps", "a timer that is too short", { steps: [step({ timerSeconds: MIN_TIMER_SECONDS - 1 })] }],
    ["steps", "a timer that is too long", { steps: [step({ timerSeconds: MAX_TIMER_SECONDS + 1 })] }],
    ["steps", "a fractional timer", { steps: [step({ timerSeconds: 30.5 })] }],
    ["steps", "a timer label that is too long", { steps: [step({ timerLabel: "x".repeat(MAX_TIMER_LABEL_LENGTH + 1) })] }],
    ["macros", "missing fat", { macros: { calories: 350, protein: 12, carbs: 55 } }],
    ["macros", "NaN calories", { macros: { calories: NaN, protein: 12, carbs: 55, fat: 8 } }],
    ["macros", "negative protein", { macros: { calories: 350, protein: -1, carbs: 55, fat: 8 } }],
    ["totalTimeMinutes", "zero", { totalTimeMinutes: 0 }],
    ["totalTimeMinutes", "too long", { totalTimeMinutes: MAX_TOTAL_TIME_MINUTES + 1 }],
    ["totalTimeMinutes", "a fraction", { totalTimeMinutes: 7.5 }],
    ["tags", "missing", { tags: undefined }],
    ["tags", "too many", { tags: times(MAX_GENERATED_TAGS + 1, () => "x") }],
    ["tags", "a tag that is too long", { tags: ["x".repeat(MAX_GENERATED_TAG_LENGTH + 1)] }],
  ])("%s: rejects %s", (field, _case, overrides) => {
    const result = validateGeneratedRecipe(recipe(overrides), []);

    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors).toEqual([expect.stringContaining(field)]);
  });

  it("reports every bad field at once, so the retry can fix them all", () => {
    const result = validateGeneratedRecipe(recipe({ title: "", servings: 0 }), []);

    expect(!result.ok && result.errors).toEqual([
      expect.stringContaining("title"),
      expect.stringContaining("servings"),
    ]);
  });

  describe("ingredients the user avoids", () => {
    const withIngredients = (...names: string[]) => recipe({ ingredients: names.map((name) => ingredient({ name })) });

    it("rejects an ingredient containing an avoided term, ignoring case", () => {
      expect(validateGeneratedRecipe(withIngredients("Crunchy Peanut Butter"), ["peanut"])).toEqual({
        ok: false,
        errors: ['ingredient "Crunchy Peanut Butter" contains "peanut", which the user must avoid'],
      });
    });

    it.each([
      ["peanuts", "Peanut butter"],
      ["tomatoes", "Tomato paste"],
      ["eggs", "Egg"],
      ["strawberries", "Strawberry jam"],
      ["cookies", "Cookie crumbs"],
    ])('matches the plural "%s" against the singular "%s"', (term, name) => {
      expect(validateGeneratedRecipe(withIngredients(name), [term])).toEqual({
        ok: false,
        errors: [`ingredient "${name}" contains "${term}", which the user must avoid`],
      });
    });

    it("reports a hit together with other errors, so the one retry can fix both", () => {
      const result = validateGeneratedRecipe(recipe({ title: "", ingredients: [ingredient({ name: "Shrimp" })] }), ["shrimp"]);

      expect(!result.ok && result.errors).toEqual([
        expect.stringContaining("title"),
        expect.stringContaining('"Shrimp"'),
      ]);
    });

    it("lists every hit", () => {
      const result = validateGeneratedRecipe(withIngredients("Shrimp", "Cilantro", "Rice"), ["shrimp", " CILANTRO "]);

      expect(!result.ok && result.errors).toEqual([
        expect.stringContaining('"Shrimp"'),
        expect.stringContaining('"Cilantro"'),
      ]);
    });

    it("ignores blank avoid terms instead of matching every ingredient", () => {
      expect(validateGeneratedRecipe(withIngredients("Rice"), ["", "  ", "s"])).toMatchObject({ ok: true });
    });

    it("misses an allergen the name doesn't spell out (a safety net only)", () => {
      expect(validateGeneratedRecipe(withIngredients("Butter"), ["dairy"])).toMatchObject({ ok: true });
    });
  });
});

describe("GENERATED_RECIPE_SCHEMA", () => {
  const fullRecipe = recipe({
    macros: { calories: 350, protein: 12, carbs: 55, fat: 8, fiber: 5, sodium: 120 },
  });
  const result = validateGeneratedRecipe(fullRecipe, []);
  if (!result.ok) throw new Error("fixture must be valid");
  const kept = result.recipe;
  const propertyNames = (schema: { properties: object }) => Object.keys(schema.properties).sort();
  const keyNames = (value: object) => Object.keys(value).sort();

  it("describes exactly the fields the validator keeps", () => {
    expect(propertyNames(GENERATED_RECIPE_SCHEMA)).toEqual(keyNames(kept));
    expect(propertyNames(GENERATED_RECIPE_SCHEMA.properties.ingredients.items)).toEqual(keyNames(kept.ingredients[0]));
    expect(propertyNames(GENERATED_RECIPE_SCHEMA.properties.steps.items)).toEqual(keyNames(kept.steps[0]));
    expect(propertyNames(GENERATED_RECIPE_SCHEMA.properties.macros)).toEqual(keyNames(kept.macros));
  });

  it("requires every top-level field and lets steps omit their timer", () => {
    expect([...GENERATED_RECIPE_SCHEMA.required].sort()).toEqual(keyNames(kept));
    expect(GENERATED_RECIPE_SCHEMA.properties.steps.items.required).toEqual(["text"]);
  });

  it("forbids extra fields", () => {
    expect(GENERATED_RECIPE_SCHEMA.additionalProperties).toBe(false);
  });
});
