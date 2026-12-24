import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Recipe } from "@/lib/interfaces";
import { RecipeBook } from "@/components/cookbook/RecipeBook";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const recipe = (steps: Recipe["steps"]): Recipe => ({
  userId: "user@example.com",
  title: "Chili",
  ingredients: [{ name: "beans", amount: 1, unit: "can" }],
  steps,
  servings: 2,
  macros: { calories: 500, protein: 30, carbs: 40, fat: 20 },
  tags: [],
  isFavorite: false,
  createdAt: new Date("2026-12-01"),
  updatedAt: new Date("2026-12-01"),
});

const render = (steps: Recipe["steps"], overrides: Partial<Recipe> = {}) =>
  renderToStaticMarkup(<RecipeBook recipes={[{ ...recipe(steps), ...overrides }]} initialIndex={0} />);

describe("RecipeBook steps", () => {
  it("renders an old recipe whose steps are plain strings", () => {
    const html = render(["Brown the onions", "Simmer for an hour"]);

    expect(html).toContain("Brown the onions");
    expect(html).toContain("Simmer for an hour");
  });

  it("shows a step's timer with its label", () => {
    const html = render([{ text: "Simmer", timerSeconds: 600, timerLabel: "Sauce" }]);

    expect(html).toContain("Simmer");
    expect(html).toContain("⏱ Sauce · 10:00");
  });
});

describe("RecipeBook Save to my cookbook", () => {
  it.each([
    ["a generated recipe not yet saved", { source: "generated" as const }, true],
    ["a generated recipe already saved", { source: "generated" as const, savedToCookbook: true }, false],
    ["a recipe the user wrote", {}, false],
  ])("%s → button shown: %s", (_case, overrides, shown) => {
    expect(render(["Stir"], overrides).includes("Save to my cookbook")).toBe(shown);
  });
});
