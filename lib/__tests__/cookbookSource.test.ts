import { describe, expect, it, vi } from "vitest";
import type { Recipe } from "@/lib/interfaces";
import type { Stat } from "@/lib/stats/types";

const mocks = vi.hoisted(() => ({ getRecipesInRange: vi.fn() }));
vi.mock("@/lib/datalayer", () => ({
  RecipeData: function RecipeData() {
    return { getRecipesInRange: mocks.getRecipesInRange };
  },
}));

import { computeCookbookStats, cookbookSource } from "@/lib/stats/cookbookSource";

const ctx = { userId: "user@example.com", range: { from: "2026-12-01", to: "2026-12-31" } };
const DEC_10 = new Date(2026, 11, 10);
const NOV_10 = new Date(2026, 10, 10);

const recipe = (fields: Partial<Recipe>): Recipe => ({
  userId: "user@example.com",
  title: "Recipe",
  ingredients: [],
  steps: [],
  servings: 2,
  macros: { calories: 500, protein: 30, carbs: 40, fat: 20 },
  tags: [],
  isFavorite: false,
  createdAt: DEC_10,
  updatedAt: DEC_10,
  ...fields,
});

const values = (stats: Stat[]) => Object.fromEntries(stats.map((stat) => [stat.id, stat.value]));
const recipes = (count: number) => ({ kind: "number", value: count, unit: "recipes" });

describe("computeCookbookStats", () => {
  it("counts recipes added to the cookbook in the range, new favourites, top tags and recipes last cooked", () => {
    const stats = computeCookbookStats(
      [
        recipe({ tags: ["Dinner", "Quick"], isFavorite: true, lastCooked: DEC_10 }),
        recipe({ tags: ["dinner ", "Spicy", "DINNER", " "] }), // one recipe counts once per tag; blanks skipped
        recipe({ tags: ["Quick", "Dinner"], source: "generated", savedToCookbook: true }),
        recipe({ tags: ["Dinner"], source: "generated", lastCooked: DEC_10 }), // cooked, but never saved to the cookbook
        recipe({ tags: ["Old"], isFavorite: true, createdAt: NOV_10, lastCooked: DEC_10 }), // added before the range
        recipe({ createdAt: NOV_10, lastCooked: NOV_10 }),
      ],
      ctx
    );

    expect(values(stats)).toEqual({
      "cookbook.recipesAdded": recipes(3),
      "cookbook.favourites": recipes(1),
      "cookbook.topTags": {
        kind: "ranking",
        items: [
          { label: "Dinner", value: 3 }, // case and spacing ignored
          { label: "Quick", value: 2 },
          { label: "Spicy", value: 1 },
        ],
      },
      "cookbook.recipesLastCooked": recipes(3),
    });
    expect(stats.every((stat) => stat.sourceId === "cookbook")).toBe(true);
  });

  it("lists at most the top 5 tags", () => {
    const stats = computeCookbookStats([recipe({ tags: ["a", "b", "c", "d", "e", "f"] }), recipe({ tags: ["f"] })], ctx);
    expect(values(stats)["cookbook.topTags"]).toEqual({
      kind: "ranking",
      items: ["f", "a", "b", "c", "d"].map((label) => ({ label, value: label === "f" ? 2 : 1 })),
    });
  });

  it("counts a recipe only by its latest cook: one cooked in the range and again after it is left out", () => {
    const cookedAgainInJanuary = recipe({ createdAt: NOV_10, lastCooked: new Date(2027, 0, 5) });
    expect(computeCookbookStats([cookedAgainInJanuary], ctx)).toEqual([]);
  });

  it.each([
    ["only cooked", [recipe({ createdAt: NOV_10, lastCooked: DEC_10 })], ["cookbook.recipesLastCooked"]],
    ["only added, with tags", [recipe({ tags: ["Quick"] })], ["cookbook.recipesAdded", "cookbook.favourites", "cookbook.topTags"]],
    ["only added, untagged", [recipe({})], ["cookbook.recipesAdded", "cookbook.favourites"]],
    ["nothing in the range", [recipe({ createdAt: NOV_10 })], []],
    ["no recipes", [], []],
  ])("with recipes %s, leaves out the empty groups", (_, input, ids) => {
    expect(computeCookbookStats(input, ctx).map((stat) => stat.id)).toEqual(ids);
  });
});

describe("cookbookSource.load", () => {
  it("loads the user's recipes for the range", async () => {
    const found = [recipe({})];
    mocks.getRecipesInRange.mockResolvedValueOnce(found);

    expect(await cookbookSource.load(ctx)).toBe(found);
    expect(mocks.getRecipesInRange).toHaveBeenCalledWith("user@example.com", "2026-12-01", "2026-12-31");
  });
});
