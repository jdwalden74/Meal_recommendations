import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MealDetailModal } from "@/components/calendar/MealDetailModal";
import type { Meal } from "@/components/calendar/types";

const mocks = vi.hoisted(() => ({ StarRating: vi.fn(() => null) }));
vi.mock("@/components/ui/StarRating", () => ({ StarRating: mocks.StarRating }));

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
    <MealDetailModal
      meal={meal()}
      isOpen
      onClose={() => {}}
      date="2026-12-24"
      canGetRecipe
      onRecipeLinked={() => {}}
      {...props}
    />
  );

describe("MealDetailModal rating", () => {
  it("rates the meal with its type, so ratings can be compared by meal", () => {
    render();
    expect(mocks.StarRating).toHaveBeenCalledWith(expect.objectContaining({ mealId: "m1", mealType: "dinner" }), undefined);
  });
});

describe("MealDetailModal skipped toggle", () => {
  const skippedBox = /<input type="checkbox"[^>]*>/;

  it.each([
    ["unticked for a meal not skipped", meal(), false],
    ["ticked for a skipped meal", meal({ skipped: true }), true],
  ])("is %s", (_label, shown, checked) => {
    const box = render({ meal: shown, onSkippedChange: () => {} }).match(skippedBox)?.[0];
    expect(box).toBeDefined();
    expect(box?.includes("checked")).toBe(checked);
  });

  it("is hidden when skipping can't be saved", () => {
    expect(render()).not.toMatch(skippedBox);
  });
});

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

  it('hides "Get recipe" when the meal can\'t get one (a second meal of its type that day)', () => {
    expect(render({ canGetRecipe: false })).not.toContain("Get recipe");
  });

  it('still offers "Cook" for a linked meal that can\'t get a new recipe', () => {
    expect(render({ canGetRecipe: false, meal: meal({ recipeId: "64b7f0c2a1b2c3d4e5f60718" }) })).toContain("Cook<");
  });

  it("shows neither when the meal's day isn't known", () => {
    const html = render({ date: undefined });

    expect(html).not.toContain("Get recipe");
    expect(html).not.toContain("Cook<");
  });
});
