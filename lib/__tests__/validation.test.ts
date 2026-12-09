import { describe, expect, it } from "vitest";
import {
  isValidIsoDate,
  validateDayMeals,
  validateMeal,
  validateNutrition,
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

  it("checks format only, not calendar validity (current behavior)", () => {
    expect(isValidIsoDate("2026-13-45")).toBe(true);
    expect(isValidIsoDate("2026-02-30")).toBe(true);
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

  // Documents current behavior: only the type is checked, not the range.
  // The item says "No behavior change", so these are pinned rather than fixed.
  it("accepts negative macros (current behavior)", () => {
    expect(validateNutrition({ ...nutrition(), calories: -100 })).toBe(true);
    expect(validateNutrition({ ...nutrition(), fat: -1 })).toBe(true);
  });

  it("accepts NaN and Infinity macros (current behavior)", () => {
    expect(validateNutrition({ ...nutrition(), protein: NaN })).toBe(true);
    expect(validateNutrition({ ...nutrition(), carbs: Infinity })).toBe(true);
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
      validateMeal(meal({ description: "warm", ingredients: ["oats"], rating: 4 }))
    ).toBe(true);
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
