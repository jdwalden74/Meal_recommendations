import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MealDetailModal } from "@/components/calendar/MealDetailModal";
import type { Meal } from "@/components/calendar/types";

vi.mock("@/components/ui/StarRating", () => ({ StarRating: () => null }));

const meal = (overrides: Partial<Meal> = {}): Meal => ({
  id: "m1",
  name: "Chicken curry",
  type: "dinner",
  time: "7:00 PM",
  image: "",
  nutrition: { calories: 600, protein: 40, carbs: 50, fat: 20 },
  ...overrides,
});

const render = (props: Partial<Parameters<typeof MealDetailModal>[0]> = {}) =>
  renderToStaticMarkup(
    <MealDetailModal meal={meal()} isOpen onClose={() => {}} date="2026-12-24" onRecipeLinked={() => {}} {...props} />
  );

describe("MealDetailModal recipe actions", () => {
  it('offers "Get recipe" for a meal without a recipe', () => {
    const html = render();

    expect(html).toContain("Get recipe");
    expect(html).not.toContain("Cook<");
  });

  it('offers "Cook" once the meal is linked to a recipe', () => {
    const html = render({ meal: meal({ recipeId: "64b7f0c2a1b2c3d4e5f60718" }) });

    expect(html).toContain("Cook<");
    expect(html).not.toContain("Get recipe");
  });

  it("shows neither when the meal's day isn't known", () => {
    const html = render({ date: undefined });

    expect(html).not.toContain("Get recipe");
    expect(html).not.toContain("Cook<");
  });
});
