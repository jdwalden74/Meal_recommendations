import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/llmPrompt";
import type { DayMeals, Meal, MealPlan, UserPreferences } from "@/lib/interfaces";
import type { RecommendedFood } from "@/lib/ml";

// Snapshots pin the exact system prompt text. They were recorded from the code
// while it still lived in app/api/llm/route.ts, so they prove the move changed nothing.

const TODAY = "2026-12-16"; // a Wednesday

const meal = (type: Meal["type"], name: string, calories: number): Meal => ({
  id: `${type}-${name}`,
  name,
  type,
  time: "",
  image: "",
  nutrition: { calories, protein: 10, carbs: 20, fat: 5 },
});

const day = (date: string, meals: Meal[] = []): DayMeals => ({ date, status: "planned", meals });

const plan = (weekStartDate: string, days: DayMeals[]): MealPlan => ({
  userId: "user@example.com",
  weekStartDate,
  days,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const preferences: UserPreferences = {
  userId: "user@example.com",
  dietaryRestrictions: ["vegetarian"],
  allergies: ["peanuts", "shellfish"],
  dislikedIngredients: ["olives"],
  cuisinePreferences: ["Italian", "Mexican"],
  caloricTarget: 2100,
  budgetPerWeek: 120,
  maxCookTimeMinutes: 30,
  updatedAt: new Date(0),
};

const plans: MealPlan[] = [
  // Listed out of order: the summary sorts weeks and days itself.
  plan("2026-12-21", [
    day("2026-12-28", [meal("dinner", "Chili", 700)]),
    day("2026-12-22"),
    day("2026-12-24"),
    day("2026-12-31", [meal("dinner", "Late soup", 400)]),
  ]),
  plan("2026-12-14", [
    day("2026-12-15", [meal("lunch", "Past salad", 300)]),
    day("2026-12-17", [meal("dinner", "Tacos", 650), meal("breakfast", "Oats", 350)]),
    day("2026-12-16"),
  ]),
];

const recommendations: RecommendedFood[] = Array.from({ length: 9 }, (_, i) => ({
  name: `Food ${i + 1}`,
  category: "Vegetables",
  calories: 100 + i,
  protein_g: 1,
  carbs_g: 2,
  fat_g: 3,
  fiber_g: 4,
}));

describe("buildSystemPrompt", () => {
  it("with preferences, plans and recommendations", () => {
    expect(buildSystemPrompt(preferences, plans, TODAY, recommendations)).toMatchSnapshot();
  });

  it("for a new user with no preferences, plans or recommendations", () => {
    expect(buildSystemPrompt(null, [], TODAY, [])).toMatchSnapshot();
  });
});
