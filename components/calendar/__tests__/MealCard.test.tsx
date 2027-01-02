import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MealCard } from "@/components/calendar/MealCard";
import type { Meal } from "@/components/calendar/types";

const meal: Meal = { id: "m1", name: "Pasta", type: "dinner", time: "", image: "", nutrition: { calories: 900, protein: 30, carbs: 120, fat: 30 } };
const render = (shown: Meal) => renderToStaticMarkup(<MealCard meal={shown} onClick={() => {}} />);

describe("MealCard", () => {
  it.each([
    ["shows", { ...meal, skipped: true }, true],
    ["doesn't show", meal, false],
  ])('%s "Skipped" on the meal', (_label, shown, expected) => {
    expect(render(shown).includes("Skipped")).toBe(expected);
  });
});
