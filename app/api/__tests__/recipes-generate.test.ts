import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  data,
  expectNoDataAccess,
  jsonRequest,
  rawRequest,
  setSession,
  signInAs,
  signedOutSessions,
} from "./routeTestUtils";

const llm = vi.hoisted(() => ({ chat: vi.fn() }));

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);
vi.mock("@/lib/llm", () => llm);

import { POST } from "@/app/api/recipes/generate/route";

const URL = "/api/recipes/generate";
const USER = "user@example.com";
const NOW = new Date("2026-12-24T12:00:00Z");
const RECIPE_ID = "64b7f0c2a1b2c3d4e5f60718";

const curry = {
  id: "m1",
  name: "Chicken Curry",
  type: "dinner",
  time: "7:00 PM",
  image: "curry.jpg",
  nutrition: { calories: 600, protein: 40, carbs: 50, fat: 20 },
};
const oats = { ...curry, id: "m0", name: "Oats", type: "breakfast" };
const day = { date: "2026-12-24", status: "planned", meals: [oats, curry] };
const plan = { userId: USER, weekStartDate: "2026-12-20", days: [day] };
const linkedDay = { ...day, meals: [oats, { ...curry, recipeId: RECIPE_ID }] };

const slot = { weekStartDate: "2026-12-20", date: "2026-12-24", mealType: "dinner" };

const generated = {
  title: "Chicken curry",
  servings: 1,
  ingredients: [{ name: "Chicken thighs", amount: 8, unit: "oz" }],
  steps: [{ text: "Simmer the curry.", timerSeconds: 900, timerLabel: "Simmer" }],
  macros: { calories: 640, protein: 42, carbs: 48, fat: 24 },
  totalTimeMinutes: 30,
  tags: ["curry"],
};
const savedRecipe = { ...generated, userId: USER, isFavorite: false, source: "generated", nameKey: "chicken curry" };

const post = (body: unknown) => POST(jsonRequest(URL, "POST", body));

beforeEach(() => {
  vi.clearAllMocks();
  llm.chat.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  signInAs(USER);
  data.meals.getMealPlan.mockResolvedValue(plan as never);
  data.recipes.createRecipe.mockResolvedValue({ insertedId: RECIPE_ID });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  // mockReset also drops unused mockResolvedValueOnce values, so none leak into the next test.
  for (const fn of [
    data.meals.getMealPlan,
    data.recipes.createRecipe,
    data.recipes.findGeneratedByName,
    data.recipes.countGeneratedSince,
    data.recipes.getRecipesByIds,
    data.prefs.getPreferences,
  ]) {
    fn.mockReset();
  }
});

describe("recipes/generate: no session → 401", () => {
  it.each(signedOutSessions)("POST with %s", async (_label, session) => {
    setSession(session);
    const res = await post(slot);

    expect(res.status).toBe(401);
    expectNoDataAccess();
    expect(llm.chat).not.toHaveBeenCalled();
  });
});

describe("recipes/generate: invalid body → 400", () => {
  it.each([
    ["malformed JSON", () => POST(rawRequest(URL, "POST", "{x"))],
    ["null body", () => post(null)],
    ["bad weekStartDate", () => post({ ...slot, weekStartDate: "Dec 20" })],
    ["date outside the week", () => post({ ...slot, date: "2026-12-27" })],
    ["unknown meal type", () => post({ ...slot, mealType: "brunch" })],
    ["newVersion not a boolean", () => post({ ...slot, newVersion: "yes" })],
  ])("%s", async (_label, send) => {
    const res = await send();

    expect(res.status).toBe(400);
    expectNoDataAccess();
    expect(llm.chat).not.toHaveBeenCalled();
  });
});

describe("recipes/generate: generating", () => {
  it("404s when the slot has no meal in the signed-in user's plan", async () => {
    const res = await post({ ...slot, mealType: "lunch" });

    expect(res.status).toBe(404);
    expect(data.meals.getMealPlan).toHaveBeenCalledWith(USER, "2026-12-20");
    expect(llm.chat).not.toHaveBeenCalled();
  });

  it("saves a valid recipe for the signed-in user and links the meal, ignoring a body userId", async () => {
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));
    const res = await post({ ...slot, userId: "someone-else@example.com" });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ recipe: { ...savedRecipe, _id: RECIPE_ID }, day: linkedDay });
    expect(data.recipes.findGeneratedByName).toHaveBeenCalledWith(USER, "chicken curry");
    expect(data.recipes.createRecipe).toHaveBeenCalledWith(savedRecipe);
    expect(data.meals.upsertDay).toHaveBeenCalledWith(USER, "2026-12-20", linkedDay);
    expect(llm.chat).toHaveBeenCalledTimes(1);
  });

  it("asks for the user's defaultServings, or 1 when unset", async () => {
    llm.chat.mockResolvedValue(JSON.stringify(generated));
    await post(slot);
    data.prefs.getPreferences.mockResolvedValueOnce({ allergies: [], dislikedIngredients: [], dietaryRestrictions: [], defaultServings: 4 } as never);
    await post({ ...slot, newVersion: true });

    expect(data.prefs.getPreferences).toHaveBeenCalledWith(USER);
    expect(llm.chat.mock.calls[0][0][0].content).toContain("Servings: 1.");
    expect(llm.chat.mock.calls[1][0][0].content).toContain("Servings: 4.");
  });

  it("asks for the meal's own servings over the user's defaultServings", async () => {
    const forFour = { ...plan, days: [{ ...day, meals: [oats, { ...curry, servings: 4 }] }] };
    data.meals.getMealPlan.mockResolvedValue(forFour as never);
    data.prefs.getPreferences.mockResolvedValueOnce({ allergies: [], dislikedIngredients: [], dietaryRestrictions: [], defaultServings: 2 } as never);
    llm.chat.mockResolvedValue(JSON.stringify(generated));
    await post(slot);

    expect(llm.chat.mock.calls[0][0][0].content).toContain("Servings: 4.");
  });

  it.each([
    ["reuses it when it was made for the meal's servings", 4, 0],
    ["generates one for the meal's servings when it was made for another count", 1, 1],
  ])("with an earlier recipe of the same name, %s", async (_label, earlierServings, generations) => {
    const forFour = { ...plan, days: [{ ...day, meals: [oats, { ...curry, servings: 4 }] }] };
    data.meals.getMealPlan.mockResolvedValue(forFour as never);
    data.recipes.findGeneratedByName.mockResolvedValueOnce({ ...savedRecipe, _id: RECIPE_ID, servings: earlierServings });
    llm.chat.mockResolvedValue(JSON.stringify({ ...generated, servings: 4 }));
    const res = await post(slot);

    expect(res.status).toBe(200);
    expect(llm.chat).toHaveBeenCalledTimes(generations);
    expect((await res.json()).recipe.servings).toBe(4);
  });

  it("retries once after an invalid reply, then saves the corrected recipe", async () => {
    llm.chat.mockResolvedValueOnce("not JSON").mockResolvedValueOnce(JSON.stringify(generated));
    const res = await post(slot);

    expect(res.status).toBe(200);
    expect(llm.chat).toHaveBeenCalledTimes(2);
    expect(data.recipes.createRecipe).toHaveBeenCalledWith(savedRecipe);
  });

  it("returns 502 after two invalid replies, saving nothing", async () => {
    llm.chat.mockResolvedValue("not JSON");
    const res = await post(slot);

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Couldn't create a recipe for this meal. Try again." });
    expect(llm.chat).toHaveBeenCalledTimes(2);
    expect(data.recipes.createRecipe).not.toHaveBeenCalled();
    expect(data.meals.upsertDay).not.toHaveBeenCalled();
  });
});

describe("recipes/generate: the plan changing while the recipe is made", () => {
  const planWithDay = (changedDay: unknown) => ({ ...plan, days: [changedDay] });

  it("links into the day as it is after generating, keeping edits made meanwhile", async () => {
    const eggs = { ...oats, id: "m2", name: "Eggs" };
    data.meals.getMealPlan
      .mockResolvedValueOnce(plan as never)
      .mockResolvedValueOnce(planWithDay({ ...day, meals: [eggs, curry] }) as never);
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));
    const res = await post(slot);

    expect(res.status).toBe(200);
    const expectedDay = { ...day, meals: [eggs, { ...curry, recipeId: RECIPE_ID }] };
    expect(data.meals.upsertDay).toHaveBeenCalledWith(USER, "2026-12-20", expectedDay);
  });

  it.each([
    ["holds a different meal", { ...day, meals: [oats, { ...curry, name: "Tacos" }] }],
    ["has no meal of that type", { ...day, meals: [oats] }],
  ])("returns 409 with the saved recipe when the slot now %s, changing nothing", async (_case, changedDay) => {
    data.meals.getMealPlan.mockResolvedValueOnce(plan as never).mockResolvedValueOnce(planWithDay(changedDay) as never);
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));
    const res = await post(slot);

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ recipe: { _id: RECIPE_ID } });
    expect(data.meals.upsertDay).not.toHaveBeenCalled();
  });
});

describe("recipes/generate: a meal already linked to a recipe", () => {
  const COOKBOOK_ID = "64b7f0c2a1b2c3d4e5f60777";
  const linkedPlan = { ...plan, days: [{ ...day, meals: [oats, { ...curry, recipeId: COOKBOOK_ID }] }] };
  const cookbookRecipe = { _id: COOKBOOK_ID, userId: USER, title: "Grandma's curry" };

  it("returns the linked recipe without calling the LLM or changing the link", async () => {
    data.meals.getMealPlan.mockResolvedValue(linkedPlan as never);
    data.recipes.getRecipesByIds.mockResolvedValueOnce([cookbookRecipe]);
    const res = await post(slot);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ recipe: cookbookRecipe, day: linkedPlan.days[0] });
    expect(data.recipes.getRecipesByIds).toHaveBeenCalledWith(USER, [COOKBOOK_ID]);
    expect(llm.chat).not.toHaveBeenCalled();
    expect(data.meals.upsertDay).not.toHaveBeenCalled();
  });

  it("generates a recipe and relinks when the linked recipe was deleted", async () => {
    data.meals.getMealPlan.mockResolvedValue(linkedPlan as never);
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));
    const res = await post(slot);

    expect(res.status).toBe(200);
    expect(data.meals.upsertDay).toHaveBeenCalledWith(USER, "2026-12-20", linkedDay);
  });

  it("makes a new version instead when newVersion is true", async () => {
    data.meals.getMealPlan.mockResolvedValue(linkedPlan as never);
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));
    await post({ ...slot, newVersion: true });

    expect(data.recipes.getRecipesByIds).not.toHaveBeenCalled();
    expect(data.meals.upsertDay).toHaveBeenCalledWith(USER, "2026-12-20", linkedDay);
  });
});

describe("recipes/generate: reuse by name", () => {
  const previous = { ...savedRecipe, _id: "64b7f0c2a1b2c3d4e5f60799" };

  it("links the user's last generated recipe for the same meal name without calling the LLM", async () => {
    data.recipes.findGeneratedByName.mockResolvedValueOnce(previous);
    const res = await post(slot);

    expect(res.status).toBe(200);
    const reusedDay = { ...day, meals: [oats, { ...curry, recipeId: previous._id }] };
    expect(await res.json()).toEqual({ recipe: previous, day: reusedDay });
    expect(data.meals.upsertDay).toHaveBeenCalledWith(USER, "2026-12-20", reusedDay);
    expect(llm.chat).not.toHaveBeenCalled();
    expect(data.recipes.createRecipe).not.toHaveBeenCalled();
  });

  it("makes a different version when newVersion is true", async () => {
    data.recipes.findGeneratedByName.mockResolvedValueOnce(previous);
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));
    const res = await post({ ...slot, newVersion: true });

    expect(await res.json()).toMatchObject({ recipe: { _id: RECIPE_ID } });
    expect(data.recipes.findGeneratedByName).not.toHaveBeenCalled();
  });
});

describe("recipes/generate: daily limit", () => {
  it("returns 429 once the user has generated 30 recipes in the last 24 hours", async () => {
    data.recipes.countGeneratedSince.mockResolvedValueOnce(30);
    const res = await post(slot);

    expect(res.status).toBe(429);
    expect(data.recipes.countGeneratedSince).toHaveBeenCalledWith(USER, new Date("2026-12-23T12:00:00Z"));
    expect(llm.chat).not.toHaveBeenCalled();
  });

  it("allows the 30th recipe", async () => {
    data.recipes.countGeneratedSince.mockResolvedValueOnce(29);
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));

    expect((await post(slot)).status).toBe(200);
  });

  it("skips the limit for an email in RECIPE_UNLIMITED_EMAILS, ignoring case and spaces", async () => {
    vi.stubEnv("RECIPE_UNLIMITED_EMAILS", "james@example.com, User@Example.com");
    data.recipes.countGeneratedSince.mockResolvedValueOnce(500);
    llm.chat.mockResolvedValueOnce(JSON.stringify(generated));

    expect((await post(slot)).status).toBe(200);
  });

  it("still limits emails that aren't on the list", async () => {
    vi.stubEnv("RECIPE_UNLIMITED_EMAILS", "james@example.com");
    data.recipes.countGeneratedSince.mockResolvedValueOnce(30);

    expect((await post(slot)).status).toBe(429);
  });
});
