import { describe, expect, it } from "vitest";
import type { DayMeals, Meal, MealPlan, Recipe } from "@/lib/interfaces";
import {
  isFirstOfType,
  linkedRecipeIds,
  mealSlot,
  placeRecipe,
  recipePlacement,
  withLinkedRecipes,
  withRecipeId,
} from "@/lib/mealPlanRecipes";
import { validateRecipeGeneration, validateRecipePlacement } from "@/lib/validation";

const CHILI_ID = "64b7f0c2a1b2c3d4e5f60718";
const chiliMacros = { calories: 550, protein: 35, carbs: 45, fat: 18 };

const recipe = () =>
  ({
    _id: CHILI_ID,
    title: "Chili",
    photoUrl: "https://abc.public.blob.vercel-storage.com/chili.jpg",
    macros: chiliMacros,
  }) as unknown as Recipe;

const meal = (overrides: Partial<Meal> = {}): Meal => ({
  id: "m1",
  name: "Oats",
  type: "breakfast",
  time: "8:00 AM",
  image: "",
  nutrition: { calories: 300, protein: 10, carbs: 50, fat: 5 },
  ...overrides,
});

const day = (meals: Meal[], date = "2026-12-09"): DayMeals => ({ date, status: "planned", meals });
const plan = (days: DayMeals[]) => ({ userId: "user@example.com", weekStartDate: "2026-12-07", days }) as MealPlan;

const linkedDinner = meal({ id: "m2", name: "Old chili name", type: "dinner", recipeId: CHILI_ID });

describe("linkedRecipeIds", () => {
  it("lists each linked recipe once across plans and days", () => {
    const plans = [plan([day([meal(), linkedDinner])]), plan([day([linkedDinner, meal({ recipeId: "other" })])])];
    expect(linkedRecipeIds(plans)).toEqual([CHILI_ID, "other"]);
  });

  it("is empty when no meal is linked", () => {
    expect(linkedRecipeIds([plan([day([meal()])])])).toEqual([]);
  });
});

describe("withLinkedRecipes", () => {
  it("shows a linked meal with its recipe's current name and macros", () => {
    const linked = withLinkedRecipes(plan([day([linkedDinner])]), [recipe()]);
    expect(linked.days[0].meals[0]).toEqual({ ...linkedDinner, name: "Chili", nutrition: chiliMacros });
  });

  it("keeps the copied values and drops the link when the recipe was deleted", () => {
    const linked = withLinkedRecipes(plan([day([linkedDinner])]), []);
    expect(linked.days[0].meals[0]).toStrictEqual(meal({ id: "m2", name: "Old chili name", type: "dinner" }));
  });

  it("leaves meals without a recipe unchanged", () => {
    const original = plan([day([meal()])]);
    expect(withLinkedRecipes(original, [recipe()])).toEqual(original);
  });
});

describe("placeRecipe", () => {
  const recipeMeal = { name: "Chili", image: recipe().photoUrl, nutrition: chiliMacros, recipeId: CHILI_ID };

  it("creates the day when the plan has none for that date", () => {
    const placed = placeRecipe(undefined, "2026-12-09", "dinner", recipe());
    expect(placed).toEqual({
      date: "2026-12-09",
      status: "planned",
      meals: [{ ...recipeMeal, id: expect.any(String), type: "dinner", time: "" }],
    });
  });

  it("adds the meal when the day has nothing in that slot", () => {
    const placed = placeRecipe(day([meal()]), "2026-12-09", "dinner", recipe());
    expect(placed.meals).toEqual([meal(), { ...recipeMeal, id: expect.any(String), type: "dinner", time: "" }]);
  });

  it("replaces the slot's first meal, keeping its id and time, and leaves the rest alone", () => {
    const dinner = meal({ id: "m2", name: "Pasta", type: "dinner", time: "7:00 PM" });
    const secondDinner = meal({ id: "m3", name: "Salad", type: "dinner" });
    const placed = placeRecipe(day([meal(), dinner, secondDinner]), "2026-12-09", "dinner", recipe());
    expect(placed.meals).toEqual([
      meal(),
      { ...recipeMeal, id: "m2", type: "dinner", time: "7:00 PM" },
      secondDinner,
    ]);
  });

  it("uses an empty image when the recipe has no photo", () => {
    const placed = placeRecipe(undefined, "2026-12-09", "lunch", { ...recipe(), photoUrl: undefined });
    expect(placed.meals[0].image).toBe("");
  });
});

describe("recipePlacement", () => {
  // 2026-12-06 is a Sunday.
  it.each([
    { date: "2026-12-06", weekStartDate: "2026-12-06", when: "a Sunday starts its own week" },
    { date: "2026-12-09", weekStartDate: "2026-12-06", when: "a Wednesday" },
    { date: "2026-12-12", weekStartDate: "2026-12-06", when: "a Saturday ends the week" },
    { date: "2027-01-01", weekStartDate: "2026-12-27", when: "the week crosses a year" },
  ])("puts $date in the week starting $weekStartDate ($when)", ({ date, weekStartDate }) => {
    expect(recipePlacement(CHILI_ID, date, "dinner")).toEqual({ recipeId: CHILI_ID, weekStartDate, date, mealType: "dinner" });
  });

  it("builds a body the placement route accepts", () => {
    expect(validateRecipePlacement(recipePlacement(CHILI_ID, "2026-12-09", "lunch"))).toBeNull();
  });
});

describe("mealSlot", () => {
  it("names the slot with its Sunday week start, in a body the generate route accepts", () => {
    const slot = mealSlot("2026-12-09", "dinner");

    expect(slot).toEqual({ weekStartDate: "2026-12-06", date: "2026-12-09", mealType: "dinner" });
    expect(validateRecipeGeneration(slot)).toBeNull();
  });
});

describe("isFirstOfType", () => {
  const oats = { id: "a", type: "breakfast" };
  const curry = { id: "b", type: "dinner" };
  const tacos = { id: "c", type: "dinner" };

  it.each([
    ["the only meal of its type", oats, true],
    ["the first dinner", curry, true],
    ["a second dinner", tacos, false],
  ])("%s → %s", (_case, meal, expected) => {
    expect(isFirstOfType([oats, curry, tacos], meal)).toBe(expected);
  });
});

describe("withRecipeId", () => {
  const curry = { id: "b", type: "dinner", name: "Curry" };

  it("links the recipe to the meal it was requested for", () => {
    expect(withRecipeId(curry, "b", CHILI_ID)).toEqual({ ...curry, recipeId: CHILI_ID });
  });

  it.each([
    ["another meal is open now", curry, "a"],
    ["no meal is open", null, "b"],
  ])("changes nothing when %s", (_case, selected, mealId) => {
    expect(withRecipeId(selected, mealId, CHILI_ID)).toBe(selected);
  });
});
