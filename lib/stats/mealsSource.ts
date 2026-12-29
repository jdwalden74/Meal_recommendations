import { addDays, format, parseISO } from "date-fns";
import { MealPlanData } from "@/lib/datalayer";
import type { DayMeals, Meal, MealType, NutritionalInfo } from "@/lib/interfaces";
import type { Stat, StatValue, StatsContext, StatsDataSource } from "@/lib/stats/types";

// Meal stats for Wrapped (docs/design/wrapped.md §3). Counting rule (James, 2026-12-11): a past
// planned meal counts as eaten unless it is marked skipped, so every stat here is "eaten".

const SOURCE_ID = "meals";
const MAIN_MEALS: MealType[] = ["breakfast", "lunch", "dinner"];
const ON_TARGET_TOLERANCE = 0.1; // a day within ±10% of the calorie target is on target
const TOP_MEALS = 5;
type Macro = keyof Pick<NutritionalInfo, "calories" | "protein" | "carbs" | "fat">;
const MACROS: { key: Macro; title: string; unit: string }[] = [
  { key: "calories", title: "Average daily calories", unit: "kcal" },
  { key: "protein", title: "Average daily protein", unit: "g" },
  { key: "carbs", title: "Average daily carbs", unit: "g" },
  { key: "fat", title: "Average daily fat", unit: "g" },
];

const isoDate = (day: Date) => format(day, "yyyy-MM-dd");

export const mealsSource: StatsDataSource<DayMeals> = {
  id: SOURCE_ID,
  label: "Meals",
  /** The user's planned days in the range, up to today: later days haven't been eaten yet. */
  async load({ userId, range }: StatsContext) {
    const plans = await new MealPlanData().getPlansInRange(userId, range.from, range.to);
    const today = isoDate(new Date());
    const lastDay = range.to < today ? range.to : today;
    return plans.flatMap((plan) => plan.days).filter((day) => day.date >= range.from && day.date <= lastDay);
  },
  compute: computeMealStats,
};

/** The meal stats for `days` (one entry per date); none when no meal was eaten. */
export function computeMealStats(days: DayMeals[], { caloricTarget }: StatsContext): Stat[] {
  const eatenDays = days.filter((day) => day.meals.length > 0);
  const meals = eatenDays.flatMap((day) => day.meals);
  if (meals.length === 0) return [];

  const dayCount = eatenDays.length;
  const stat = (id: string, title: string, value: StatValue, sampleSize: number): Stat => ({
    id: `${SOURCE_ID}.${id}`,
    sourceId: SOURCE_ID,
    title,
    value,
    basis: "eaten",
    sampleSize,
  });
  const number = (value: number, unit?: string): StatValue => ({ kind: "number", value, ...(unit && { unit }) });
  const dayTotal = (day: DayMeals, key: Macro) => sum(day.meals.map((meal) => meal.nutrition[key]));

  const stats = [
    stat("daysEaten", "Days with meals", number(dayCount, "days"), dayCount),
    stat("mealsEaten", "Meals eaten", number(meals.length, "meals"), meals.length),
    stat("longestFullStreak", "Longest streak of full days", number(longestFullStreak(eatenDays), "days"), dayCount),
    ...MACROS.map(({ key, title, unit }) =>
      stat(`avg${capitalize(key)}`, title, number(Math.round(sum(eatenDays.map((day) => dayTotal(day, key))) / dayCount), unit), dayCount)
    ),
  ];
  if (caloricTarget) {
    const onTarget = eatenDays.filter((day) => Math.abs(dayTotal(day, "calories") - caloricTarget) <= caloricTarget * ON_TARGET_TOLERANCE);
    stats.push(stat("daysOnTarget", "Days within 10% of your calorie target", number(onTarget.length, "days"), dayCount));
  }
  const byName = countByName(meals);
  stats.push(
    stat("distinctMeals", "Different meals", number(byName.length, "meals"), meals.length),
    stat("topMeals", "Most eaten meals", { kind: "ranking", items: byName.slice(0, TOP_MEALS) }, meals.length),
    stat("caloriesByMealType", "Calories by meal", caloriesByType(meals), meals.length),
    stat("snacks", "Snacks", number(meals.filter((meal) => meal.type === "snack").length, "snacks"), meals.length)
  );
  return stats;
}

/** The most consecutive dates that each had a breakfast, lunch and dinner. */
function longestFullStreak(days: DayMeals[]): number {
  const fullDates = days
    .filter((day) => MAIN_MEALS.every((type) => day.meals.some((meal) => meal.type === type)))
    .map((day) => day.date)
    .sort();
  let longest = 0;
  let current = 0;
  fullDates.forEach((date, i) => {
    const followsPrevious = i > 0 && isoDate(addDays(parseISO(fullDates[i - 1]), 1)) === date;
    current = followsPrevious ? current + 1 : 1;
    longest = Math.max(longest, current);
  });
  return longest;
}

/** Meals counted by name (case and spacing ignored), most eaten first, labelled as first written. */
function countByName(meals: Meal[]): { label: string; value: number }[] {
  const counts = new Map<string, { label: string; value: number }>();
  for (const meal of meals) {
    const key = meal.name.trim().toLowerCase().replace(/\s+/g, " ");
    const entry = counts.get(key) ?? { label: meal.name.trim(), value: 0 };
    entry.value++;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => b.value - a.value);
}

/** Total calories per meal type, largest first; types never eaten are left out. */
function caloriesByType(meals: Meal[]): StatValue {
  const totals = new Map<MealType, number>();
  for (const meal of meals) totals.set(meal.type, (totals.get(meal.type) ?? 0) + meal.nutrition.calories);
  const items = [...totals].map(([label, value]) => ({ label, value: Math.round(value) }));
  return { kind: "ranking", items: items.sort((a, b) => b.value - a.value) };
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const capitalize = (word: string) => word[0].toUpperCase() + word.slice(1);
