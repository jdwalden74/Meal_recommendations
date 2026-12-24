import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Meal, UserPreferences } from "@/lib/interfaces";

const llm = vi.hoisted(() => ({ chat: vi.fn() }));
vi.mock("@/lib/llm", () => llm);

import { GENERATED_RECIPE_SCHEMA } from "@/lib/generatedRecipeSchema";
import { buildRecipePrompt, generateRecipe, recipeNameKey } from "@/lib/recipeGeneration";

const meal = (overrides: Partial<Meal> = {}): Meal => ({
  id: "m1",
  name: "Chicken curry",
  type: "dinner",
  time: "7:00 PM",
  image: "",
  nutrition: { calories: 600, protein: 40, carbs: 50, fat: 20 },
  ...overrides,
});

const preferences = (overrides: Partial<UserPreferences> = {}): UserPreferences => ({
  userId: "user@example.com",
  dietaryRestrictions: [],
  allergies: [],
  dislikedIngredients: [],
  cuisinePreferences: [],
  caloricTarget: 2000,
  updatedAt: new Date("2026-12-01"),
  ...overrides,
});

const validRecipe = (ingredientName = "Chicken thighs") => ({
  title: "Chicken curry",
  servings: 1,
  ingredients: [{ name: ingredientName, amount: 8, unit: "oz" }],
  steps: [{ text: "Simmer the curry.", timerSeconds: 900, timerLabel: "Simmer" }],
  macros: { calories: 600, protein: 40, carbs: 50, fat: 20 },
  totalTimeMinutes: 30,
  tags: ["curry"],
});

const reply = (value: unknown) => JSON.stringify(value);

beforeEach(() => {
  llm.chat.mockReset();
});

describe("recipeNameKey", () => {
  it.each([
    ["Chicken curry", "chicken curry"],
    ["  Chicken   Curry ", "chicken curry"],
    ["CHICKEN\tCURRY", "chicken curry"],
  ])("%j → %j", (name, key) => {
    expect(recipeNameKey(name)).toBe(key);
  });
});

describe("buildRecipePrompt", () => {
  it("describes the planned meal, its nutrition and the servings", () => {
    const prompt = buildRecipePrompt(
      meal({ description: "Mild coconut curry", ingredients: ["chicken", "coconut milk"] }),
      2,
      null
    );

    expect(prompt).toContain("planned dinner: Chicken curry.");
    expect(prompt).toContain("Description: Mild coconut curry");
    expect(prompt).toContain("Planned ingredients: chicken, coconut milk");
    expect(prompt).toContain("600 kcal, 40 g protein, 50 g carbs, 20 g fat");
    expect(prompt).toContain("Servings: 2.");
  });

  it("leaves out a missing description and ingredients", () => {
    const prompt = buildRecipePrompt(meal(), 1, null);

    expect(prompt).not.toContain("Description:");
    expect(prompt).not.toContain("Planned ingredients:");
  });

  it("turns allergies, dislikes, dietary restrictions and max cook time into hard constraints", () => {
    const prompt = buildRecipePrompt(
      meal(),
      1,
      preferences({
        allergies: ["peanuts"],
        dislikedIngredients: ["cilantro"],
        dietaryRestrictions: ["halal"],
        maxCookTimeMinutes: 45,
      })
    );

    expect(prompt).toContain("- NEVER include peanuts under any circumstances.");
    expect(prompt).toContain("- Do not use cilantro.");
    expect(prompt).toContain("- The recipe must be halal.");
    expect(prompt).toContain("- Total time at most 45 minutes.");
  });

  it("asks for US units and JSON matching the schema", () => {
    const prompt = buildRecipePrompt(meal(), 1, null);

    expect(prompt).toContain("US units only: tsp, tbsp, cup, fl oz, oz, lb, piece, clove, can, pinch,");
    expect(prompt).toContain(JSON.stringify(GENERATED_RECIPE_SCHEMA));
  });
});

describe("generateRecipe", () => {
  it("returns a valid first reply after one LLM call", async () => {
    llm.chat.mockResolvedValueOnce(reply(validRecipe()));

    await expect(generateRecipe(meal(), 1, null)).resolves.toEqual(validRecipe());
    expect(llm.chat).toHaveBeenCalledTimes(1);
    expect(llm.chat).toHaveBeenCalledWith([{ role: "user", content: buildRecipePrompt(meal(), 1, null) }]);
  });

  it.each(["```json", "```JSON", "```"])("accepts JSON wrapped in a %s code fence", async (fence) => {
    llm.chat.mockResolvedValueOnce(fence + "\n" + reply(validRecipe()) + "\n```");

    await expect(generateRecipe(meal(), 1, null)).resolves.toEqual(validRecipe());
  });

  it("retries once with the errors fed back, then returns the corrected recipe", async () => {
    const badReply = reply({ ...validRecipe(), servings: 0 });
    llm.chat.mockResolvedValueOnce(badReply).mockResolvedValueOnce(reply(validRecipe()));

    await expect(generateRecipe(meal(), 1, null)).resolves.toEqual(validRecipe());
    expect(llm.chat).toHaveBeenCalledTimes(2);
    expect(llm.chat.mock.calls[1][0]).toEqual([
      { role: "user", content: buildRecipePrompt(meal(), 1, null) },
      { role: "model", content: badReply },
      {
        role: "user",
        content:
          "Your last answer had these problems:\n- servings must be a whole number from 1 to 12\n" +
          "Reply again with only the corrected JSON object.",
      },
    ]);
  });

  it("treats a reply that isn't JSON as an error to retry", async () => {
    llm.chat.mockResolvedValueOnce("Sure! Here is your recipe.").mockResolvedValueOnce(reply(validRecipe()));

    await expect(generateRecipe(meal(), 1, null)).resolves.toEqual(validRecipe());
    expect(llm.chat.mock.calls[1][0][2].content).toContain("recipe must be a JSON object");
  });

  it.each([
    ["an allergy", { allergies: ["peanuts"] }],
    ["a disliked ingredient", { dislikedIngredients: ["peanut"] }],
  ])("retries when an ingredient matches %s", async (_case, prefs) => {
    llm.chat.mockResolvedValueOnce(reply(validRecipe("Peanut butter"))).mockResolvedValueOnce(reply(validRecipe()));

    await expect(generateRecipe(meal(), 1, preferences(prefs))).resolves.toEqual(validRecipe());
    expect(llm.chat.mock.calls[1][0][2].content).toContain('"Peanut butter"');
  });

  it("gives up with null after two invalid replies, without a third call", async () => {
    llm.chat.mockResolvedValue("not a recipe");

    await expect(generateRecipe(meal(), 1, null)).resolves.toBeNull();
    expect(llm.chat).toHaveBeenCalledTimes(2);
  });

  it("lets an LLM failure reach the caller", async () => {
    llm.chat.mockRejectedValueOnce(new Error("LLM down"));

    await expect(generateRecipe(meal(), 1, null)).rejects.toThrow("LLM down");
  });
});
