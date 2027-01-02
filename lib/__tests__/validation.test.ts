import { describe, expect, it } from "vitest";
import type { DayMeals } from "@/lib/interfaces";
import {
  isValidIsoDate,
  MAX_LABEL_LENGTH,
  MAX_LIST_ITEMS,
  MAX_NAME_LENGTH,
  MAX_STEP_LENGTH,
  MAX_TIMER_LABEL_LENGTH,
  MAX_TIMER_SECONDS,
  MIN_TIMER_SECONDS,
  MAX_TEXT_LENGTH,
  MAX_URL_LENGTH,
  validateDayMeals,
  validateMeal,
  validateNewRecipe,
  validateNutrition,
  validateRecipePlacement,
  validateRecipeUpdate,
  validateShoppingList,
  validateShoppingListUpdate,
  withKnownFields,
} from "@/lib/validation";

const nutrition = () => ({ calories: 500, protein: 30, carbs: 50, fat: 15 });

const meal = (overrides: Record<string, unknown> = {}) => ({
  id: "m1",
  name: "Oatmeal",
  type: "breakfast",
  time: "8:00 AM",
  image: "",
  nutrition: nutrition(),
  ...overrides,
});

const day = (overrides: Record<string, unknown> = {}) => ({
  date: "2026-12-07",
  status: "planned",
  meals: [meal()],
  ...overrides,
});

describe("isValidIsoDate", () => {
  it("accepts YYYY-MM-DD strings", () => {
    expect(isValidIsoDate("2026-12-09")).toBe(true);
    expect(isValidIsoDate("1999-01-01")).toBe(true);
  });

  it.each([
    ["non-string number", 20261209],
    ["undefined", undefined],
    ["null", null],
    ["Date object", new Date("2026-12-09")],
    ["empty string", ""],
    ["slashes", "2026/12/09"],
    ["US order", "12-09-2026"],
    ["single-digit month/day", "2026-1-9"],
    ["datetime", "2026-12-09T00:00:00Z"],
    ["leading space", " 2026-12-09"],
    ["trailing text", "2026-12-09x"],
  ])("rejects %s", (_label, value) => {
    expect(isValidIsoDate(value)).toBe(false);
  });

  it.each(["2026-13-45", "2026-00-10", "2026-12-00", "2026-02-30", "2026-02-29", "2026-04-31"])(
    "rejects impossible calendar date %s",
    (value) => {
      expect(isValidIsoDate(value)).toBe(false);
    }
  );

  it("accepts a leap day in a leap year", () => {
    expect(isValidIsoDate("2024-02-29")).toBe(true);
  });
});

describe("validateNutrition", () => {
  it("accepts an object with four numeric macros", () => {
    expect(validateNutrition(nutrition())).toBe(true);
  });

  it("accepts zero macros", () => {
    expect(validateNutrition({ calories: 0, protein: 0, carbs: 0, fat: 0 })).toBe(true);
  });

  it("ignores extra fields", () => {
    expect(validateNutrition({ ...nutrition(), fiber: 5 })).toBe(true);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["string", "500 kcal"],
    ["number", 500],
  ])("rejects %s", (_label, value) => {
    expect(validateNutrition(value)).toBe(false);
  });

  it.each(["calories", "protein", "carbs", "fat"])("rejects missing %s", (field) => {
    const n: Record<string, unknown> = nutrition();
    delete n[field];
    expect(validateNutrition(n)).toBe(false);
  });

  it.each(["calories", "protein", "carbs", "fat"])("rejects string %s", (field) => {
    expect(validateNutrition({ ...nutrition(), [field]: "10" })).toBe(false);
  });

  it.each(["calories", "protein", "carbs", "fat"])("rejects null %s", (field) => {
    expect(validateNutrition({ ...nutrition(), [field]: null })).toBe(false);
  });

  it.each([
    ["negative", -1],
    ["NaN", NaN],
    ["Infinity", Infinity],
  ])("rejects a %s macro", (_label, value) => {
    for (const field of ["calories", "protein", "carbs", "fat", "fiber", "sodium"]) {
      expect(validateNutrition({ ...nutrition(), [field]: value })).toBe(false);
    }
  });

  it("accepts optional fiber and sodium, and rejects them when not a number", () => {
    expect(validateNutrition({ ...nutrition(), fiber: 4, sodium: 0 })).toBe(true);
    expect(validateNutrition({ ...nutrition(), fiber: "4" })).toBe(false);
    expect(validateNutrition({ ...nutrition(), sodium: null })).toBe(false);
  });
});

describe("validateMeal", () => {
  it("accepts a complete meal", () => {
    expect(validateMeal(meal())).toBe(true);
  });

  it.each(["breakfast", "lunch", "dinner", "snack"])("accepts type %s", (type) => {
    expect(validateMeal(meal({ type }))).toBe(true);
  });

  it("accepts optional fields being present", () => {
    expect(
      validateMeal(meal({ description: "warm", ingredients: ["oats"], rating: 4, recipeId: "r1", servings: 4 }))
    ).toBe(true);
  });

  it("rejects a non-string recipeId", () => {
    expect(validateMeal(meal({ recipeId: 7 }))).toBe(false);
  });

  it("accepts structured ingredient amounts and a cuisine", () => {
    const ingredientAmounts = [{ name: "rice", amount: 1, unit: "cup" }, { name: "eggs", amount: 2, unit: "" }];
    expect(validateMeal(meal({ ingredientAmounts, cuisine: "Thai" }))).toBe(true);
  });

  it.each([
    ["ingredientAmounts not a list", { ingredientAmounts: "1 cup rice" }],
    ["an ingredient amount of 0", { ingredientAmounts: [{ name: "rice", amount: 0, unit: "cup" }] }],
    ["an ingredient in a non-US unit", { ingredientAmounts: [{ name: "rice", amount: 200, unit: "g" }] }],
    ["an ingredient without a name", { ingredientAmounts: [{ name: " ", amount: 1, unit: "cup" }] }],
    ["more than 200 ingredients", { ingredientAmounts: Array(201).fill({ name: "rice", amount: 1, unit: "cup" }) }],
    ["a blank cuisine", { cuisine: "" }],
    ["a cuisine over 50 characters", { cuisine: "x".repeat(51) }],
    ["a non-text cuisine", { cuisine: 3 }],
  ])("rejects %s", (_label, changes) => {
    expect(validateMeal(meal(changes))).toBe(false);
  });

  it.each([1, 12])("accepts servings %j", (servings) => {
    expect(validateMeal(meal({ servings }))).toBe(true);
  });

  it.each([0, 13, 1.5, "2", null])("rejects servings %j", (servings) => {
    expect(validateMeal(meal({ servings }))).toBe(false);
  });

  it.each([
    ["skipped, with when", { skipped: true, skippedAt: "2026-12-24T19:30:00.000Z" }],
    ["no longer skipped", { skipped: false }],
  ])("accepts a meal marked %s", (_label, changes) => {
    expect(validateMeal(meal(changes))).toBe(true);
  });

  it.each([
    ["skipped not a boolean", { skipped: "yes" }],
    ["skippedAt not a date", { skipped: true, skippedAt: "yesterday" }],
    ["skippedAt not text", { skipped: true, skippedAt: 1766604600000 }],
  ])("rejects %s", (_label, changes) => {
    expect(validateMeal(meal(changes))).toBe(false);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["string", "Oatmeal"],
  ])("rejects %s", (_label, value) => {
    expect(validateMeal(value)).toBe(false);
  });

  it.each(["id", "name", "type", "time", "image", "nutrition"])("rejects missing %s", (field) => {
    const m: Record<string, unknown> = meal();
    delete m[field];
    expect(validateMeal(m)).toBe(false);
  });

  it.each(["id", "name", "time", "image"])("rejects non-string %s", (field) => {
    expect(validateMeal(meal({ [field]: 123 }))).toBe(false);
  });

  it("rejects an unknown meal type", () => {
    expect(validateMeal(meal({ type: "brunch" }))).toBe(false);
    expect(validateMeal(meal({ type: "Breakfast" }))).toBe(false);
  });

  it("rejects invalid nutrition", () => {
    expect(validateMeal(meal({ nutrition: { calories: 500 } }))).toBe(false);
  });
});

describe("validateDayMeals", () => {
  it("accepts a valid day", () => {
    expect(validateDayMeals(day())).toBe(true);
  });

  it("accepts a day with no meals", () => {
    expect(validateDayMeals(day({ meals: [], status: "none" }))).toBe(true);
  });

  it.each(["planned", "in-progress", "none"])("accepts status %s", (status) => {
    expect(validateDayMeals(day({ status }))).toBe(true);
  });

  it("accepts several valid meals", () => {
    expect(
      validateDayMeals(day({ meals: [meal(), meal({ id: "m2", type: "lunch" })] }))
    ).toBe(true);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["array", []],
    ["string", "2026-12-07"],
  ])("rejects %s", (_label, value) => {
    expect(validateDayMeals(value)).toBe(false);
  });

  it("rejects a bad date", () => {
    expect(validateDayMeals(day({ date: "12/07/2026" }))).toBe(false);
    expect(validateDayMeals(day({ date: "2026-02-30" }))).toBe(false);
    expect(validateDayMeals(day({ date: ["2026-12-07"] }))).toBe(false);
    const d: Record<string, unknown> = day();
    delete d.date;
    expect(validateDayMeals(d)).toBe(false);
  });

  it("rejects an unknown or missing status", () => {
    expect(validateDayMeals(day({ status: "done" }))).toBe(false);
    const d: Record<string, unknown> = day();
    delete d.status;
    expect(validateDayMeals(d)).toBe(false);
  });

  it("rejects meals that are not an array", () => {
    expect(validateDayMeals(day({ meals: meal() }))).toBe(false);
    expect(validateDayMeals(day({ meals: undefined }))).toBe(false);
  });

  it("rejects the day if any meal is invalid", () => {
    expect(validateDayMeals(day({ meals: [meal(), meal({ type: "brunch" })] }))).toBe(false);
  });
});

describe("withKnownFields", () => {
  it("keeps every DayMeals, Meal and NutritionalInfo field that is present", () => {
    const full = day({
      meals: [
        meal({
          description: "warm",
          ingredients: ["1 cup oats"],
          ingredientAmounts: [{ name: "oats", amount: 1, unit: "cup" }],
          cuisine: "Scottish",
          rating: 4,
          recipeId: "r1",
          servings: 4,
          skipped: true,
          skippedAt: "2026-12-24T19:30:00.000Z",
          nutrition: { ...nutrition(), fiber: 5, sodium: 100 },
        }),
      ],
    });
    expect(withKnownFields(full as DayMeals)).toEqual(full);
  });

  it("does not add optional fields that were absent", () => {
    expect(withKnownFields(day() as DayMeals).meals[0]).toEqual(meal());
  });

  it("drops unknown fields at every level", () => {
    const withExtras = day({
      userId: "someone-else",
      meals: [meal({ $set: { admin: true }, nutrition: { ...nutrition(), sugar: 9 } })],
    });
    expect(withKnownFields(withExtras as DayMeals)).toEqual(day());
  });
});

describe("validateRecipePlacement", () => {
  const RECIPE_ID = "64b7f0c2a1b2c3d4e5f60718";
  const placement = (overrides: Record<string, unknown> = {}) => ({
    recipeId: RECIPE_ID,
    weekStartDate: "2026-12-07",
    date: "2026-12-09",
    mealType: "dinner",
    ...overrides,
  });

  it.each(["2026-12-07", "2026-12-13"])("accepts the first and last day of the week (%s)", (date) => {
    expect(validateRecipePlacement(placement({ date }))).toBeNull();
  });

  const invalid: [string, Record<string, unknown>, string][] = [
    ["missing recipeId", placement({ recipeId: undefined }), "recipeId must be a recipe id."],
    ["recipeId not an ObjectId", placement({ recipeId: "r1" }), "recipeId must be a recipe id."],
    ["bad weekStartDate", placement({ weekStartDate: "Dec 7" }), "weekStartDate must be a valid ISO date string (YYYY-MM-DD)."],
    ["impossible date", placement({ date: "2026-02-30" }), "date must be a valid ISO date string (YYYY-MM-DD)."],
    ["date before the week", placement({ date: "2026-12-06" }), "date must fall in the week starting weekStartDate."],
    ["date after the week", placement({ date: "2026-12-14" }), "date must fall in the week starting weekStartDate."],
    ["unknown meal type", placement({ mealType: "brunch" }), "mealType must be one of breakfast, lunch, dinner, snack."],
  ];

  it.each(invalid)("rejects %s", (_label, body, message) => {
    expect(validateRecipePlacement(body)).toBe(message);
  });
});

const ingredient = (overrides: Record<string, unknown> = {}) => ({ name: "beans", amount: 1, unit: "can", ...overrides });
const listItem = (overrides: Record<string, unknown> = {}) => ({ ...ingredient(), checked: false, ...overrides });
const tooLong = (length: number) => "x".repeat(length + 1);
const tooMany = (item: unknown) => Array(MAX_LIST_ITEMS + 1).fill(item);

const recipe = (overrides: Record<string, unknown> = {}) => ({
  title: "Chili",
  ingredients: [ingredient()],
  steps: [{ text: "Simmer" }],
  servings: 2,
  macros: nutrition(),
  ...overrides,
});

const STEP_ERROR = "each of steps must be { text ≤ 500 chars, timerSeconds? whole 5–21600, timerLabel? ≤ 40 chars }";
const step = (overrides: Record<string, unknown> = {}) => ({ text: "Simmer", timerSeconds: 600, ...overrides });
const stepCases: [string, unknown][] = [
  ["step as plain text (old format)", "Simmer"],
  ["step not an object", 1],
  ["step without text", { timerSeconds: 600 }],
  ["step text too long", step({ text: tooLong(MAX_STEP_LENGTH) })],
  ["timer under the minimum", step({ timerSeconds: MIN_TIMER_SECONDS - 1 })],
  ["timer over the maximum", step({ timerSeconds: MAX_TIMER_SECONDS + 1 })],
  ["timer not a whole number", step({ timerSeconds: 90.5 })],
  ["timer as text", step({ timerSeconds: "600" })],
  ["timer label too long", step({ timerLabel: tooLong(MAX_TIMER_LABEL_LENGTH) })],
  ["step with an unknown field", step({ done: true })],
];

describe("validateNewRecipe", () => {
  it("accepts a minimal recipe and one with every optional field", () => {
    expect(validateNewRecipe(recipe())).toBeNull();
    expect(
      validateNewRecipe(recipe({ tags: ["dinner"], notes: "Spicy", photoUrl: "https://x/y.jpg", isFavorite: true }))
    ).toBeNull();
  });

  it("accepts what the recipe form sends for a new, untouched recipe", () => {
    const blankForm = recipe({ title: "Soup", ingredients: [ingredient({ name: "", unit: "" })], steps: [{ text: "" }] });
    expect(validateNewRecipe(blankForm)).toBeNull();
  });

  it("accepts values exactly at each limit", () => {
    const atLimits = recipe({
      title: "x".repeat(MAX_NAME_LENGTH),
      ingredients: Array(MAX_LIST_ITEMS).fill(ingredient({ amount: 0 })),
      steps: [
        { text: "x".repeat(MAX_STEP_LENGTH), timerSeconds: MIN_TIMER_SECONDS },
        { text: "Bake", timerSeconds: MAX_TIMER_SECONDS, timerLabel: "x".repeat(MAX_TIMER_LABEL_LENGTH) },
      ],
      tags: ["x".repeat(MAX_LABEL_LENGTH)],
      notes: "x".repeat(MAX_TEXT_LENGTH),
      photoUrl: "x".repeat(MAX_URL_LENGTH),
    });
    expect(validateNewRecipe(atLimits)).toBeNull();
  });

  const invalid: [string, Record<string, unknown>, string][] = [
    ["missing title", recipe({ title: undefined }), "title is required"],
    ["title too long", recipe({ title: tooLong(MAX_NAME_LENGTH) }), `title must be at most ${MAX_NAME_LENGTH} characters`],
    ["missing ingredients", recipe({ ingredients: undefined }), "ingredients must be an array"],
    ["too many ingredients", recipe({ ingredients: tooMany(ingredient()) }), `ingredients must have at most ${MAX_LIST_ITEMS} items`],
    ["ingredient not an object", recipe({ ingredients: ["beans"] }), "each of ingredients must be { name, amount ≥ 0, unit }"],
    ["ingredient negative amount", recipe({ ingredients: [ingredient({ amount: -1 })] }), "each of ingredients must be { name, amount ≥ 0, unit }"],
    ["ingredient amount as string", recipe({ ingredients: [ingredient({ amount: "1" })] }), "each of ingredients must be { name, amount ≥ 0, unit }"],
    ["ingredient name too long", recipe({ ingredients: [ingredient({ name: tooLong(MAX_NAME_LENGTH) })] }), "each of ingredients must be { name, amount ≥ 0, unit }"],
    ["ingredient unit too long", recipe({ ingredients: [ingredient({ unit: tooLong(MAX_LABEL_LENGTH) })] }), "each of ingredients must be { name, amount ≥ 0, unit }"],
    ["too many steps", recipe({ steps: tooMany({ text: "Stir" }) }), `steps must have at most ${MAX_LIST_ITEMS} items`],
    ...stepCases.map(([label, step]): [string, Record<string, unknown>, string] => [label, recipe({ steps: [step] }), STEP_ERROR]),
    ["servings 0", recipe({ servings: 0 }), "servings must be a positive number"],
    ["negative macros", recipe({ macros: { ...nutrition(), calories: -5 } }), "macros must include calories, protein, carbs, and fat, each a number ≥ 0"],
    ["missing macros", recipe({ macros: undefined }), "macros must include calories, protein, carbs, and fat, each a number ≥ 0"],
    ["tags not an array", recipe({ tags: "dinner" }), "tags must be an array"],
    ["tag too long", recipe({ tags: [tooLong(MAX_LABEL_LENGTH)] }), `each of tags must be text of at most ${MAX_LABEL_LENGTH} characters`],
    ["notes too long", recipe({ notes: tooLong(MAX_TEXT_LENGTH) }), `notes must be text of at most ${MAX_TEXT_LENGTH} characters`],
    ["photoUrl not text", recipe({ photoUrl: 7 }), `photoUrl must be text of at most ${MAX_URL_LENGTH} characters`],
    ["isFavorite not boolean", recipe({ isFavorite: "yes" }), "isFavorite must be true or false"],
  ];

  for (const [label, body, message] of invalid) {
    it(`rejects ${label}`, () => {
      expect(validateNewRecipe(body)).toBe(message);
    });
  }
});

describe("validateRecipeUpdate", () => {
  it("checks only the fields present", () => {
    expect(validateRecipeUpdate({ isFavorite: true })).toBeNull();
    expect(validateRecipeUpdate({ lastCooked: "2026-12-18" })).toBeNull();
  });

  it("rejects an invalid field that is present", () => {
    expect(validateRecipeUpdate({ title: "  " })).toBe("title is required");
    expect(validateRecipeUpdate({ servings: -2 })).toBe("servings must be a positive number");
  });

  it("accepts lastCooked as an ISO date-time", () => {
    expect(validateRecipeUpdate({ lastCooked: "2026-12-18T19:30:00.000Z" })).toBeNull();
  });

  const invalidLastCooked: [string, unknown][] = [
    ["impossible date", "2026-02-30"],
    ["impossible time", "2026-12-18T25:00:00Z"],
    ["not a date", "yesterday"],
    ["US format", "12/18/2026"],
    ["a number", 1766000000000],
    ["null", null],
  ];

  for (const [label, lastCooked] of invalidLastCooked) {
    it(`rejects lastCooked: ${label}`, () => {
      expect(validateRecipeUpdate({ lastCooked })).toBe("lastCooked must be an ISO date");
    });
  }
});

describe("validateShoppingList", () => {
  it("accepts a list with or without items", () => {
    expect(validateShoppingList({ name: "Week" })).toBeNull();
    expect(validateShoppingList({ name: "Week", items: [listItem(), listItem({ recipeId: "r1" })] })).toBeNull();
  });

  const invalid: [string, Record<string, unknown>, string][] = [
    ["missing name", { items: [] }, "name is required"],
    ["name too long", { name: tooLong(MAX_NAME_LENGTH) }, `name must be at most ${MAX_NAME_LENGTH} characters`],
    ["too many items", { name: "Week", items: tooMany(listItem()) }, `items must have at most ${MAX_LIST_ITEMS} items`],
    ["item missing checked", { name: "Week", items: [ingredient()] }, "each of items must be { name, amount ≥ 0, unit, checked }"],
    ["item numeric recipeId", { name: "Week", items: [listItem({ recipeId: 1 })] }, "each of items must be { name, amount ≥ 0, unit, checked }"],
  ];

  for (const [label, body, message] of invalid) {
    it(`rejects ${label}`, () => {
      expect(validateShoppingList(body)).toBe(message);
    });
  }
});

describe("validateShoppingListUpdate", () => {
  it("checks only the fields present", () => {
    expect(validateShoppingListUpdate({ items: [listItem({ checked: true })] })).toBeNull();
    expect(validateShoppingListUpdate({ name: "" })).toBe("name is required");
  });
});
