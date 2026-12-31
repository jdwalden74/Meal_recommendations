import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidLlmAction, parseAndValidateMealActions } from "@/lib/llmActions";

const validMeal = {
  id: "m1",
  name: "Oatmeal",
  type: "breakfast",
  time: "08:00",
  image: "",
  nutrition: { calories: 300, protein: 10, carbs: 50, fat: 5 },
};

const setMeal = { action: "set_meal", date: "2026-12-10", meal: validMeal };
const clearMeal = { action: "clear_meal", date: "2026-12-10", mealType: "dinner" };
const setPreference = { action: "set_preference", defaultServings: 2 };

const block = (obj: unknown) => `<meal_action>${JSON.stringify(obj)}</meal_action>`;

describe("isValidLlmAction", () => {
  it("accepts a well-formed set_meal action", () => {
    expect(isValidLlmAction(setMeal)).toBe(true);
  });

  it("accepts a well-formed clear_meal action for every meal type", () => {
    for (const mealType of ["breakfast", "lunch", "dinner", "snack"]) {
      expect(isValidLlmAction({ ...clearMeal, mealType })).toBe(true);
    }
  });

  it("accepts set_meal for every meal type", () => {
    for (const type of ["breakfast", "lunch", "dinner", "snack"]) {
      expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, type } })).toBe(true);
    }
  });

  it.each([null, undefined, 0, "set_meal", true, 42])("rejects non-object %p", (v) => {
    expect(isValidLlmAction(v)).toBe(false);
  });

  it("rejects an unknown action type", () => {
    expect(isValidLlmAction({ ...setMeal, action: "delete_week" })).toBe(false);
    expect(isValidLlmAction({ date: "2026-12-10", mealType: "dinner" })).toBe(false);
  });

  it.each([undefined, "", "2026-1-01", "12/10/2026", "2026-12-10T00:00:00Z", "x2026-12-10"])(
    "rejects bad date %p",
    (date) => {
      expect(isValidLlmAction({ ...setMeal, date })).toBe(false);
      expect(isValidLlmAction({ ...clearMeal, date })).toBe(false);
    },
  );

  it.each([["2026-13-45"], ["2026-02-30"], [["2026-12-10"]]])("rejects impossible or non-string date %p", (date) => {
    expect(isValidLlmAction({ ...setMeal, date })).toBe(false);
    expect(isValidLlmAction({ ...clearMeal, date })).toBe(false);
  });

  it("rejects clear_meal with a missing or unknown mealType", () => {
    expect(isValidLlmAction({ action: "clear_meal", date: "2026-12-10" })).toBe(false);
    expect(isValidLlmAction({ ...clearMeal, mealType: "brunch" })).toBe(false);
  });

  it("rejects set_meal with a missing or non-object meal", () => {
    expect(isValidLlmAction({ action: "set_meal", date: "2026-12-10" })).toBe(false);
    expect(isValidLlmAction({ ...setMeal, meal: null })).toBe(false);
    expect(isValidLlmAction({ ...setMeal, meal: "Oatmeal" })).toBe(false);
  });

  it.each(["id", "name", "type", "time", "image", "nutrition"])(
    "rejects set_meal when meal.%s is missing",
    (field) => {
      const meal: Record<string, unknown> = { ...validMeal };
      delete meal[field];
      expect(isValidLlmAction({ ...setMeal, meal })).toBe(false);
    },
  );

  it.each([
    ["id", 1],
    ["name", 5],
    ["type", "brunch"],
    ["time", 800],
    ["image", null],
    ["nutrition", null],
    ["nutrition", "lots"],
  ])("rejects set_meal when meal.%s is %p", (field, value) => {
    expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, [field]: value } })).toBe(false);
  });

  it("rejects a blank meal name", () => {
    expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, name: "   " } })).toBe(false);
  });

  it.each(["calories", "protein", "carbs", "fat"])(
    "rejects set_meal when nutrition.%s is missing or not a number",
    (macro) => {
      const missing: Record<string, unknown> = { ...validMeal.nutrition };
      delete missing[macro];
      expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, nutrition: missing } })).toBe(false);
      const wrong = { ...validMeal.nutrition, [macro]: "300" };
      expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, nutrition: wrong } })).toBe(false);
    },
  );

  it.each([
    ["negative", -1],
    ["NaN", NaN],
    ["Infinity", Infinity],
  ])("rejects a %s macro", (_label, value) => {
    const nutrition = { ...validMeal.nutrition, protein: value };
    expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, nutrition } })).toBe(false);
  });

  it.each([
    ["set_meal with userId", { ...setMeal, userId: "someone-else" }],
    ["set_meal with $set", { ...setMeal, $set: { admin: true } }],
    ["set_meal with mealType", { ...setMeal, mealType: "dinner" }],
    ["clear_meal with meal", { ...clearMeal, meal: validMeal }],
    ["set_preference with userId", { ...setPreference, userId: "someone-else" }],
    ["set_preference with caloricTarget", { ...setPreference, caloricTarget: 1200 }],
  ])("rejects %s (fields outside the action contract)", (_label, action) => {
    expect(isValidLlmAction(action)).toBe(false);
  });

  it("accepts a set_meal with structured ingredients and a cuisine", () => {
    const ingredients = [{ name: "oats", amount: 0.5, unit: "cup" }, { name: "banana", amount: 1, unit: "" }];
    expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, ingredients, cuisine: "American" } })).toBe(true);
  });

  it.each([
    ["a negative amount", [{ name: "oats", amount: -1, unit: "cup" }]],
    ["an amount of 0", [{ name: "oats", amount: 0, unit: "cup" }]],
    ["an amount as text", [{ name: "oats", amount: "1/2", unit: "cup" }]],
    ["a missing amount", [{ name: "oats", unit: "cup" }]],
    ["a metric unit", [{ name: "oats", amount: 50, unit: "g" }]],
    ["a plural unit", [{ name: "oats", amount: 2, unit: "cups" }]],
    ["a missing unit", [{ name: "oats", amount: 1 }]],
    ["a blank name", [{ name: "", amount: 1, unit: "cup" }]],
    ["names and objects mixed", ["oats", { name: "banana", amount: 1, unit: "" }]],
    ["ingredients that aren't a list", "oats, banana"],
  ])("rejects a set_meal whose ingredients have %s", (_label, ingredients) => {
    expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, ingredients } })).toBe(false);
  });

  it("accepts optional and unknown meal fields (the meal-plan route drops unknown ones on save)", () => {
    const meal = { ...validMeal, description: "warm", ingredients: ["oats"], rating: 5, extra: "x" };
    expect(isValidLlmAction({ ...setMeal, meal })).toBe(true);
  });

  it.each([1, 12])("accepts a set_meal with servings %j for that meal", (servings) => {
    expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, servings } })).toBe(true);
  });

  it.each([0, 13, 2.5, "4"])("rejects a set_meal with servings %j", (servings) => {
    expect(isValidLlmAction({ ...setMeal, meal: { ...validMeal, servings } })).toBe(false);
  });

  it.each([1, 12])("accepts set_preference with defaultServings %j (no date needed)", (defaultServings) => {
    expect(isValidLlmAction({ ...setPreference, defaultServings })).toBe(true);
  });

  it.each([0, 13, 2.5, "2", null, undefined])("rejects set_preference with defaultServings %j", (defaultServings) => {
    expect(isValidLlmAction({ ...setPreference, defaultServings })).toBe(false);
  });
});

describe("parseAndValidateMealActions", () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("returns 0 for an empty reply", () => {
    expect(parseAndValidateMealActions("")).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns 0 for a reply with no blocks", () => {
    expect(parseAndValidateMealActions("Here are some ideas for dinner.")).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("counts a single well-formed set_meal block", () => {
    expect(parseAndValidateMealActions(`Sure! ${block(setMeal)} Enjoy.`)).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("counts structured-ingredient meals and skips ones with malformed amounts or units", () => {
    const meal = (ingredients: unknown) => block({ ...setMeal, meal: { ...validMeal, ingredients } });
    const reply = [
      meal([{ name: "oats", amount: 0.5, unit: "cup" }]),
      meal([{ name: "oats", amount: "lots", unit: "cup" }]),
      meal([{ name: "oats", amount: 40, unit: "grams" }]),
      meal(["oats"]),
    ].join("\n");
    expect(parseAndValidateMealActions(reply)).toBe(2);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("counts a single well-formed clear_meal block", () => {
    expect(parseAndValidateMealActions(block(clearMeal))).toBe(1);
  });

  it("counts multiple blocks, including ones spanning lines and with whitespace", () => {
    const reply = [
      "Plan:",
      block(setMeal),
      `<meal_action>\n  ${JSON.stringify(clearMeal, null, 2)}\n</meal_action>`,
      block({ ...setMeal, date: "2026-12-11" }),
    ].join("\n");
    expect(parseAndValidateMealActions(reply)).toBe(3);
  });

  it("skips malformed JSON and warns, still counting valid blocks", () => {
    const reply = `${block(setMeal)}<meal_action>{"action": "set_meal",</meal_action>`;
    expect(parseAndValidateMealActions(reply)).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("JSON parse failed");
    expect(warn.mock.calls[0][1]).toMatchObject({ raw: '{"action": "set_meal",' });
  });

  it("skips JSON that fails validation (e.g. unknown action) and warns", () => {
    const reply = `${block({ action: "nuke", date: "2026-12-10" })}${block(clearMeal)}`;
    expect(parseAndValidateMealActions(reply)).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("failed LlmAction validation");
  });

  it("skips blocks with injected extra fields and warns", () => {
    expect(parseAndValidateMealActions(block({ ...setMeal, userId: "other" }))).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("failed LlmAction validation");
  });

  it("ignores an unclosed block", () => {
    expect(parseAndValidateMealActions(`<meal_action>${JSON.stringify(setMeal)}`)).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("treats an empty block as malformed JSON", () => {
    expect(parseAndValidateMealActions("<meal_action>   </meal_action>")).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("JSON parse failed");
  });

  it("matches blocks non-greedily so two adjacent blocks are counted separately", () => {
    expect(parseAndValidateMealActions(`${block(setMeal)}${block(setMeal)}`)).toBe(2);
  });
});
