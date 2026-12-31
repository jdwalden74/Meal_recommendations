import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/llmPrompt";
import type { ActivitySource, ActivityWorkout, DailyActivity, DayMeals, Meal, MealPlan, UserPreferences } from "@/lib/interfaces";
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
    expect(buildSystemPrompt(preferences, plans, TODAY, recommendations, [])).toMatchSnapshot();
  });

  it("for a new user with no preferences, plans or recommendations", () => {
    expect(buildSystemPrompt(null, [], TODAY, [], [])).toMatchSnapshot();
  });
});

describe("buildSystemPrompt: recent activity", () => {
  const workout = (type: string, start: string, durationMinutes: number): ActivityWorkout => ({
    type,
    start: new Date(start),
    durationMinutes,
  });
  const record = (
    date: string,
    source: ActivitySource,
    steps: number,
    activeCalories: number,
    workouts: ActivityWorkout[] = []
  ): DailyActivity => ({ userId: "user@example.com", date, source, steps, activeCalories, workouts, receivedAt: new Date(0) });

  const prompt = (activity: DailyActivity[]) => buildSystemPrompt(preferences, [], TODAY, [], activity);

  it("adds one compact line per day with activity, oldest first, as context that doesn't change the target", () => {
    const text = prompt([
      record("2026-12-16", "app", 0, 0, [workout("strength", "2026-12-16T18:00:00Z", 50)]),
      record("2026-12-14", "apple_health", 8412.4, 519.6, [workout("running", "2026-12-14T07:00:00Z", 32.2)]),
      record("2026-12-15", "apple_health", 12000, 0),
    ]);
    expect(text).toContain(
      [
        "## Recent Activity (context only)",
        "From the user's fitness tracker. Use it as context only: it does NOT change the daily caloric target above.",
        "- Mon: 8,412 steps, 520 active kcal; running 32 min",
        "- Tue: 12,000 steps",
        "- Wed: strength 50 min",
        "",
      ].join("\n")
    );
    expect(text).toContain("- Daily caloric target: 2100 kcal");
  });

  it("merges a day's sources: highest steps and calories, and no in-app copy of a watch workout", () => {
    const text = prompt([
      record("2026-12-16", "apple_health", 9000, 400, [workout("strength", "2026-12-16T18:05:00Z", 45)]),
      record("2026-12-16", "app", 0, 0, [workout("strength", "2026-12-16T18:00:00Z", 50)]),
    ]);
    expect(text).toContain("- Wed: 9,000 steps, 400 active kcal; strength 45 min\n");
  });

  it.each([
    ["no records", []],
    ["only days with nothing recorded", [record("2026-12-16", "apple_health", 0, 0)]],
  ])("leaves the section out with %s", (_, activity) => {
    expect(prompt(activity)).not.toContain("Recent Activity");
  });
});

describe("buildSystemPrompt: the activity calorie setting", () => {
  const record = (date: string, steps: number, activeCalories: number): DailyActivity => ({
    userId: "user@example.com",
    date,
    source: "apple_health",
    steps,
    activeCalories,
    workouts: [],
    receivedAt: new Date(0),
  });
  const activity = [record("2026-12-14", 8000, 400), record("2026-12-15", 3000, 0), record("2026-12-16", 9000, 1600)];
  const prompt = (setting: Partial<UserPreferences>, prefs: UserPreferences | null = { ...preferences, ...setting }) =>
    buildSystemPrompt(prefs, [], TODAY, [], activity);

  it("raises each day's target by the share of its active calories, up to the cap, in adjust mode", () => {
    const text = prompt({ activityCalories: "adjust", activityCalorieShare: 50, activityCalorieCap: 500 });
    expect(text).toContain(
      [
        "## Recent Activity (adjusts the caloric target)",
        "From the user's fitness tracker. The user chose to raise a day's caloric target by 50% of that day's " +
          "active calories, at most 500 kcal. A day listed with a target uses it; every other day uses the daily " +
          "caloric target above.",
        "- Mon: 8,000 steps, 400 active kcal → target that day: 2,300 kcal",
        "- Tue: 3,000 steps",
        "- Wed: 9,000 steps, 1,600 active kcal → target that day: 2,600 kcal",
        "",
      ].join("\n")
    );
    expect(text).toContain("- Daily caloric target: 2100 kcal");
    expect(text).not.toContain("context only");
  });

  it.each([
    ["show mode", { activityCalories: "show" as const }, preferences],
    ["no setting saved", {}, preferences],
    ["no preferences at all", {}, null],
  ])("shows activity as context without targets with %s", (_label, setting, base) => {
    const text = prompt(setting, base && { ...base, ...setting });
    expect(text).toContain("## Recent Activity (context only)");
    expect(text).toContain("- Mon: 8,000 steps, 400 active kcal\n");
    expect(text).not.toContain("target that day");
  });

  it("leaves activity out entirely in off mode", () => {
    expect(prompt({ activityCalories: "off" })).not.toContain("Recent Activity");
  });
});
