import { describe, expect, it } from "vitest";
import { ingredientLabel, ingredientNames, isChatIngredientList, toPlannedMeal, withEditedIngredients } from "@/lib/mealIngredients";
import { validateMeal } from "@/lib/validation";
import type { ChatMeal } from "@/lib/interfaces";

const rice = { name: "rice", amount: 1, unit: "cup" };
const eggs = { name: "eggs", amount: 2, unit: "" };

const chatMeal = (ingredients?: ChatMeal["ingredients"]): ChatMeal => ({
  id: "PLACEHOLDER_ID",
  name: "Fried rice",
  type: "dinner",
  time: "6:00 PM",
  image: "",
  nutrition: { calories: 600, protein: 20, carbs: 80, fat: 15 },
  ...(ingredients && { ingredients }),
});

describe("isChatIngredientList", () => {
  it.each([
    ["no ingredients", undefined],
    ["an empty list", []],
    ["plain names (older replies)", ["rice", "eggs"]],
    ["structured ingredients", [rice, eggs]],
  ])("accepts %s", (_label, value) => {
    expect(isChatIngredientList(value)).toBe(true);
  });

  it.each([
    ["names and objects mixed", ["rice", eggs]],
    ["a malformed amount", [{ ...rice, amount: Number.NaN }]],
    ["an unknown unit", [{ ...rice, unit: "handful" }]],
    ["a non-list", { rice: 1 }],
    ["null", null],
  ])("rejects %s", (_label, value) => {
    expect(isChatIngredientList(value)).toBe(false);
  });
});

describe("ingredientLabel", () => {
  it.each([
    [rice, "1 cup rice"],
    [eggs, "2 eggs"],
    [{ name: "olive oil", amount: 1.5, unit: "tbsp" }, "1.5 tbsp olive oil"],
  ])("labels %o as %s", (ingredient, label) => {
    expect(ingredientLabel(ingredient)).toBe(label);
  });
});

describe("toPlannedMeal", () => {
  it("keeps structured ingredients as amounts plus readable text, with the new id", () => {
    expect(toPlannedMeal(chatMeal([rice, eggs]), "id-1")).toEqual({
      ...chatMeal(),
      id: "id-1",
      ingredients: ["1 cup rice", "2 eggs"],
      ingredientAmounts: [rice, eggs],
    });
  });

  it("keeps plain names as they are, with no amounts", () => {
    expect(toPlannedMeal(chatMeal(["rice", "eggs"]), "id-1")).toEqual({ ...chatMeal(), id: "id-1", ingredients: ["rice", "eggs"] });
  });

  it.each([
    ["no ingredients", undefined, {}],
    ["an empty list", [], { ingredients: [] }],
  ])("adds no amounts with %s", (_label, ingredients, expected) => {
    expect(toPlannedMeal(chatMeal(ingredients), "id-1")).toEqual({ ...chatMeal(), id: "id-1", ...expected });
  });
});

describe("toPlannedMeal: what the meal-plan route will accept", () => {
  it.each([
    ["a valid cuisine", { cuisine: "Thai" }, { cuisine: "Thai" }],
    ["a blank cuisine", { cuisine: "" }, {}],
    ["a null cuisine", { cuisine: null }, {}],
    ["a numeric cuisine", { cuisine: 3 }, {}],
    ["a cuisine over 50 characters", { cuisine: "x".repeat(51) }, {}],
    ["stray ingredientAmounts beside plain names", { ingredients: ["rice"], ingredientAmounts: [{ bad: true }] }, { ingredients: ["rice"] }],
  ])("stores a meal with %s", (_label, changes, expected) => {
    const planned = toPlannedMeal({ ...chatMeal(), ...changes } as ChatMeal, "id-1");
    expect(planned).toEqual({ ...chatMeal(), id: "id-1", ...expected });
    expect(validateMeal(planned)).toBe(true);
  });
});

describe("ingredientNames", () => {
  it.each([
    ["structured amounts", { ingredients: ["1 cup rice", "2 eggs"], ingredientAmounts: [rice, eggs] }, ["rice", "eggs"]],
    ["plain names only", { ingredients: ["rice"] }, ["rice"]],
    ["no ingredients", {}, []],
  ])("lists names from %s", (_label, meal, names) => {
    expect(ingredientNames(meal)).toEqual(names);
  });
});

describe("withEditedIngredients", () => {
  const planned = { ingredients: ["1 cup rice", "2 eggs"], ingredientAmounts: [rice, eggs] };

  it("keeps the amounts while the text is unchanged", () => {
    expect(withEditedIngredients(planned, ["1 cup rice", "2 eggs"])).toEqual(planned);
  });

  it.each([
    ["an ingredient removed", ["1 cup rice"]],
    ["an ingredient added", ["1 cup rice", "2 eggs", "peas"]],
    ["an ingredient reworded", ["2 cup rice", "2 eggs"]],
  ])("drops the amounts with %s", (_label, ingredients) => {
    expect(withEditedIngredients(planned, ingredients)).toEqual({ ingredients });
  });
});
