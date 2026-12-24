import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRecipe, fetchRecipes, requestMealRecipe, saveLastCooked, updateRecipe } from "@/lib/recipeClient";

const RECIPE_ID = "64b7f0c2a1b2c3d4e5f60718";
const recipe = { _id: RECIPE_ID, title: "Chicken curry" };
const NOW = new Date("2026-12-24T12:00:00Z");

const fetchMock = vi.fn();
const respond = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("requestMealRecipe", () => {
  it("posts the meal's slot, with its Sunday week start, and returns the recipe", async () => {
    respond(200, { recipe, day: {} });

    await expect(requestMealRecipe("2026-12-24", "dinner")).resolves.toEqual({ ok: true, recipe });
    expect(fetchMock).toHaveBeenCalledWith("/api/recipes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekStartDate: "2026-12-20", date: "2026-12-24", mealType: "dinner" }),
    });
  });

  it.each([
    [429, "You can generate up to 30 recipes a day. Try again tomorrow."],
    [502, "Couldn't create a recipe for this meal. Try again."],
  ])("passes on the route's error for a %i", async (status, error) => {
    respond(status, { error });

    await expect(requestMealRecipe("2026-12-24", "dinner")).resolves.toEqual({ ok: false, error });
  });

  it("falls back to a general error when the route gives none or the network fails", async () => {
    const general = { ok: false, error: "Couldn't get a recipe for this meal. Please try again." };
    respond(500);
    await expect(requestMealRecipe("2026-12-24", "dinner")).resolves.toEqual(general);

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(requestMealRecipe("2026-12-24", "dinner")).resolves.toEqual(general);
  });
});

describe("fetchRecipe", () => {
  it("returns the recipe from the cookbook API", async () => {
    respond(200, recipe);

    await expect(fetchRecipe(RECIPE_ID)).resolves.toEqual(recipe);
    expect(fetchMock).toHaveBeenCalledWith(`/api/cookbook/${RECIPE_ID}`);
  });

  it("returns null when the recipe is missing or the network fails", async () => {
    respond(404, { error: "Not found" });
    await expect(fetchRecipe(RECIPE_ID)).resolves.toBeNull();

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(fetchRecipe(RECIPE_ID)).resolves.toBeNull();
  });
});

describe("fetchRecipes", () => {
  it("lists the recipes in a cookbook view", async () => {
    respond(200, [recipe]);

    await expect(fetchRecipes("generated")).resolves.toEqual([recipe]);
    expect(fetchMock).toHaveBeenCalledWith("/api/cookbook?view=generated");
  });

  it("returns null when the list can't be loaded", async () => {
    respond(500);
    await expect(fetchRecipes("all")).resolves.toBeNull();

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(fetchRecipes("all")).resolves.toBeNull();
  });
});

describe("updateRecipe", () => {
  it("PUTs the changes (Save to my cookbook)", async () => {
    respond(200, recipe);

    await expect(updateRecipe(RECIPE_ID, { savedToCookbook: true })).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(`/api/cookbook/${RECIPE_ID}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ savedToCookbook: true }),
    });
  });
});

describe("saveLastCooked", () => {
  it("saves now as the recipe's lastCooked", async () => {
    respond(200, recipe);

    await expect(saveLastCooked(RECIPE_ID)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(`/api/cookbook/${RECIPE_ID}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastCooked: NOW.toISOString() }),
    });
  });

  it("reports a failed save or network error as false", async () => {
    respond(400, { error: "lastCooked must be an ISO date" });
    await expect(saveLastCooked(RECIPE_ID)).resolves.toBe(false);

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(saveLastCooked(RECIPE_ID)).resolves.toBe(false);
  });
});
