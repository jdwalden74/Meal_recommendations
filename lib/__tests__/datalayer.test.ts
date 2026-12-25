import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";

// ─── Mocked MongoDB ────────────────────────────────────────────────────────────
// lib/db.ts connects to Atlas at import time, so it is replaced entirely.
// Each collection name gets its own set of mock methods; tests assert the exact
// filters and updates the data layer sends.

const mocks = vi.hoisted(() => ({
  collections: new Map<string, unknown>(),
  dbNames: [] as string[],
}));

function makeCollection() {
  const toArray = vi.fn().mockResolvedValue([]);
  const limit = vi.fn(() => ({ toArray }));
  const sort = vi.fn(() => ({ toArray, limit }));
  return {
    findOne: vi.fn().mockResolvedValue(null),
    findOneAndUpdate: vi.fn().mockResolvedValue({ ok: 1 }),
    insertOne: vi.fn().mockResolvedValue({ acknowledged: true }),
    deleteOne: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    deleteMany: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    countDocuments: vi.fn().mockResolvedValue(0),
    find: vi.fn(() => ({ sort, toArray })),
    sort,
    limit,
    toArray,
  };
}

type MockCollection = ReturnType<typeof makeCollection>;

function coll(name: string): MockCollection {
  if (!mocks.collections.has(name)) mocks.collections.set(name, makeCollection());
  return mocks.collections.get(name) as MockCollection;
}

vi.mock("../db", () => ({
  default: Promise.resolve({
    db: (name: string) => {
      mocks.dbNames.push(name);
      return { collection: (collName: string) => coll(collName) };
    },
  }),
}));

import {
  ChatHistoryData,
  MealPlanData,
  MealRatingData,
  RecipeData,
  ShoppingListData,
  UserData,
  UserPreferencesData,
} from "../datalayer";
import type { DayMeals, MealRating } from "../interfaces";

const NOW = new Date("2026-12-11T12:00:00Z");
const ALICE = "alice@example.com";
const BOB = "bob@example.com";
const ID = "64b7f0c2a1b2c3d4e5f60718";

beforeEach(() => {
  mocks.collections.clear();
  mocks.dbNames.length = 0;
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

const day = (date: string, name = "Oats"): DayMeals => ({
  date,
  status: "in-progress",
  meals: [
    {
      id: `m-${date}`,
      name,
      type: "breakfast",
      time: "08:00",
      image: "",
      nutrition: { calories: 300, protein: 10, carbs: 50, fat: 5 },
    },
  ],
});

// ─── UserPreferencesData ───────────────────────────────────────────────────────

describe("UserPreferencesData.upsertPreferences", () => {
  const prefs = {
    dietaryRestrictions: ["vegetarian"],
    allergies: ["peanuts"],
    dislikedIngredients: [],
    cuisinePreferences: ["Italian"],
    caloricTarget: 2000,
  };

  it("upserts by userId with server-set userId and updatedAt", async () => {
    await new UserPreferencesData().upsertPreferences(ALICE, prefs);
    const c = coll("userPreferences");
    expect(c.findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(c.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE },
      { $set: { ...prefs, userId: ALICE, updatedAt: NOW } },
      { upsert: true, returnDocument: "after" }
    );
    expect(mocks.dbNames).toEqual(["meal-recommendation-dev"]);
  });

  it("a userId smuggled in the body cannot override the session user", async () => {
    const sneaky = { ...prefs, userId: BOB } as typeof prefs;
    await new UserPreferencesData().upsertPreferences(ALICE, sneaky);
    const [filter, update] = coll("userPreferences").findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ userId: ALICE });
    expect(update.$set.userId).toBe(ALICE);
  });

  it("setDefaultServings changes only defaultServings, for that user, without creating preferences", async () => {
    await new UserPreferencesData().setDefaultServings(ALICE, 3);
    expect(coll("userPreferences").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE },
      { $set: { defaultServings: 3, updatedAt: NOW } },
      { returnDocument: "after" }
    );
  });

  it("getPreferences filters by userId", async () => {
    await new UserPreferencesData().getPreferences(ALICE);
    expect(coll("userPreferences").findOne).toHaveBeenCalledWith({ userId: ALICE });
  });
});

// ─── MealRatingData ────────────────────────────────────────────────────────────

describe("MealRatingData.addRating", () => {
  const rating: MealRating = {
    userId: ALICE,
    mealId: "meal-1",
    mealName: "Oats",
    rating: 4,
    nutrition: { calories: 300, protein: 10, carbs: 50, fat: 5 },
    ratedAt: new Date("2020-01-01T00:00:00Z"),
  };

  it("upserts on (userId, mealId) and overwrites ratedAt with now", async () => {
    await new MealRatingData().addRating(rating);
    expect(coll("mealRatings").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE, mealId: "meal-1" },
      { $set: { ...rating, ratedAt: NOW } },
      { upsert: true, returnDocument: "after" }
    );
  });

  it("same meal rated by two users targets two different documents", async () => {
    const data = new MealRatingData();
    await data.addRating(rating);
    await data.addRating({ ...rating, userId: BOB, rating: 1 });
    const filters = coll("mealRatings").findOneAndUpdate.mock.calls.map((c) => c[0]);
    expect(filters).toEqual([
      { userId: ALICE, mealId: "meal-1" },
      { userId: BOB, mealId: "meal-1" },
    ]);
  });

  it("getRecentRatings filters by userId, newest first, with the limit", async () => {
    const c = coll("mealRatings");
    const limit = vi.fn(() => ({ toArray: vi.fn().mockResolvedValue([]) }));
    c.sort.mockReturnValueOnce({ limit } as never);
    await new MealRatingData().getRecentRatings(ALICE, 5);
    expect(c.find).toHaveBeenCalledWith({ userId: ALICE });
    expect(c.sort).toHaveBeenCalledWith({ ratedAt: -1 });
    expect(limit).toHaveBeenCalledWith(5);
  });
});

// ─── MealPlanData.upsertDay ────────────────────────────────────────────────────

describe("MealPlanData.upsertDay", () => {
  const WEEK = "2026-12-07";

  it("creates the week with just this day when no plan exists", async () => {
    const c = coll("mealPlans");
    c.findOne.mockResolvedValueOnce(null);
    const d = day("2026-12-08");
    await new MealPlanData().upsertDay(ALICE, WEEK, d);
    expect(c.findOne).toHaveBeenCalledWith({ userId: ALICE, weekStartDate: WEEK });
    expect(c.insertOne).toHaveBeenCalledWith({
      userId: ALICE,
      weekStartDate: WEEK,
      days: [d],
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(c.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("replaces the matching date and keeps the other days in order", async () => {
    const c = coll("mealPlans");
    const mon = day("2026-12-07");
    const tue = day("2026-12-08");
    c.findOne.mockResolvedValueOnce({ userId: ALICE, weekStartDate: WEEK, days: [mon, tue] });
    const newTue = day("2026-12-08", "Pancakes");
    await new MealPlanData().upsertDay(ALICE, WEEK, newTue);
    expect(c.insertOne).not.toHaveBeenCalled();
    expect(c.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE, weekStartDate: WEEK },
      { $set: { days: [mon, newTue], updatedAt: NOW } },
      { returnDocument: "after" }
    );
  });

  it("appends the day when the date is not in the plan yet", async () => {
    const c = coll("mealPlans");
    const mon = day("2026-12-07");
    c.findOne.mockResolvedValueOnce({ userId: ALICE, weekStartDate: WEEK, days: [mon] });
    const wed = day("2026-12-09");
    await new MealPlanData().upsertDay(ALICE, WEEK, wed);
    expect(c.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE, weekStartDate: WEEK },
      { $set: { days: [mon, wed], updatedAt: NOW } },
      { returnDocument: "after" }
    );
  });

  it("reads and writes only the calling user's plan", async () => {
    const c = coll("mealPlans");
    c.findOne.mockResolvedValueOnce({ userId: BOB, weekStartDate: WEEK, days: [] });
    await new MealPlanData().upsertDay(BOB, WEEK, day("2026-12-07"));
    expect(c.findOne.mock.calls[0][0]).toEqual({ userId: BOB, weekStartDate: WEEK });
    expect(c.findOneAndUpdate.mock.calls[0][0]).toEqual({ userId: BOB, weekStartDate: WEEK });
  });
});

// ─── Base class ────────────────────────────────────────────────────────────────

describe("DataLayer base", () => {
  afterEach(() => {
    vi.doUnmock("../db");
    vi.resetModules();
  });

  it("throws before any query when the MongoDB client is missing", async () => {
    vi.resetModules();
    vi.doMock("../db", () => ({ default: undefined }));
    const { UserData: UserDataWithoutClient } = await import("../datalayer");

    await expect(new UserDataWithoutClient().getUser(ALICE)).rejects.toThrow(
      "MongoDB client is missing"
    );
  });
});

// ─── UserData: looked up by email ──────────────────────────────────────────────

describe("UserData", () => {
  it("createUser inserts the user as given", async () => {
    const user = { fname: "Alice", lname: "Smith", email: ALICE };
    await new UserData().createUser(user);
    expect(coll("users").insertOne).toHaveBeenCalledWith(user);
  });

  it("getUser finds the user by email", async () => {
    await new UserData().getUser(BOB);
    expect(coll("users").findOne).toHaveBeenCalledWith({ email: BOB });
  });
});

// ─── ChatHistoryData: always scoped by userId ──────────────────────────────────

describe("ChatHistoryData is always filtered by userId", () => {
  it("getHistory filters by userId, oldest first, capped at the limit", async () => {
    const c = coll("chatHistory");
    await new ChatHistoryData().getHistory(ALICE, 20);
    expect(c.find).toHaveBeenCalledWith({ userId: ALICE });
    expect(c.sort).toHaveBeenCalledWith({ timestamp: 1 });
    expect(c.limit).toHaveBeenCalledWith(20);
  });

  it("getHistory defaults to the last 50 messages", async () => {
    await new ChatHistoryData().getHistory(ALICE);
    expect(coll("chatHistory").limit).toHaveBeenCalledWith(50);
  });

  it("addMessage stores the given userId with a timestamp", async () => {
    const message = { userId: ALICE, role: "user" as const, content: "Hi" };
    await new ChatHistoryData().addMessage(message);
    expect(coll("chatHistory").insertOne).toHaveBeenCalledWith({ ...message, timestamp: NOW });
  });

  it("clearHistory deletes only that user's messages", async () => {
    await new ChatHistoryData().clearHistory(BOB);
    expect(coll("chatHistory").deleteMany).toHaveBeenCalledWith({ userId: BOB });
  });
});

// ─── RecipeData: always scoped by userId ───────────────────────────────────────

describe("RecipeData is always filtered by userId", () => {
  it("getRecipes with no options filters only by userId, newest first", async () => {
    const c = coll("recipes");
    await new RecipeData().getRecipes(ALICE);
    expect(c.find).toHaveBeenCalledWith({ userId: ALICE });
    expect(c.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  it("getRecipes adds search/tag/favorite filters on top of userId", async () => {
    await new RecipeData().getRecipes(ALICE, { search: "soup", tag: "quick", favoritesOnly: true });
    expect(coll("recipes").find).toHaveBeenCalledWith({
      userId: ALICE,
      isFavorite: true,
      tags: "quick",
      title: { $regex: "soup", $options: "i" },
    });
  });

  it.each([ALICE, BOB])("getRecipes view mine: %s's own recipes plus generated ones saved to the cookbook", async (user) => {
    await new RecipeData().getRecipes(user, { view: "mine" });
    expect(coll("recipes").find).toHaveBeenCalledWith({
      userId: user,
      $or: [{ source: { $ne: "generated" } }, { savedToCookbook: true }],
    });
  });

  it.each([ALICE, BOB])("getRecipes view generated: only %s's generated recipes, saved or not", async (user) => {
    await new RecipeData().getRecipes(user, { view: "generated" });
    expect(coll("recipes").find).toHaveBeenCalledWith({ userId: user, source: "generated" });
  });

  it("getRecipes view all filters only by userId", async () => {
    await new RecipeData().getRecipes(ALICE, { view: "all" });
    expect(coll("recipes").find).toHaveBeenCalledWith({ userId: ALICE });
  });

  it("getRecipe filters by userId and _id", async () => {
    await new RecipeData().getRecipe(ALICE, ID);
    expect(coll("recipes").findOne).toHaveBeenCalledWith({ userId: ALICE, _id: new ObjectId(ID) });
  });

  it("getRecipesByIds filters by userId and the ids, skipping ids that aren't ObjectIds", async () => {
    const OTHER_ID = "64b7f0c2a1b2c3d4e5f60719";
    await new RecipeData().getRecipesByIds(ALICE, [ID, "not-an-id", OTHER_ID]);
    expect(coll("recipes").find).toHaveBeenCalledWith({
      userId: ALICE,
      _id: { $in: [new ObjectId(ID), new ObjectId(OTHER_ID)] },
    });
  });

  it("getRecipesByIds for another user filters by that user", async () => {
    await new RecipeData().getRecipesByIds(BOB, [ID]);
    expect(coll("recipes").find).toHaveBeenCalledWith({ userId: BOB, _id: { $in: [new ObjectId(ID)] } });
  });

  it("updateRecipe filters by userId and _id and sets updatedAt", async () => {
    await new RecipeData().updateRecipe(ALICE, ID, { title: "New" });
    expect(coll("recipes").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE, _id: new ObjectId(ID) },
      { $set: { title: "New", updatedAt: NOW } },
      { returnDocument: "after" }
    );
  });

  it("deleteRecipe filters by userId and _id", async () => {
    await new RecipeData().deleteRecipe(BOB, ID);
    expect(coll("recipes").deleteOne).toHaveBeenCalledWith({ userId: BOB, _id: new ObjectId(ID) });
  });

  it("createRecipe stores the given userId with timestamps", async () => {
    const recipe = {
      userId: ALICE,
      title: "Soup",
      ingredients: [],
      steps: [],
      servings: 2,
      macros: { calories: 1, protein: 1, carbs: 1, fat: 1 },
      tags: [],
      isFavorite: false,
    };
    await new RecipeData().createRecipe(recipe);
    expect(coll("recipes").insertOne).toHaveBeenCalledWith({
      ...recipe,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("an invalid id throws before any query is sent", async () => {
    await expect(new RecipeData().getRecipe(ALICE, "not-an-id")).rejects.toThrow();
    expect(coll("recipes").findOne).not.toHaveBeenCalled();
  });
  it.each([ALICE, BOB])("findGeneratedByName returns %s's newest generated recipe with that name key", async (user) => {
    await new RecipeData().findGeneratedByName(user, "chicken curry");
    expect(coll("recipes").findOne).toHaveBeenCalledWith(
      { userId: user, source: "generated", nameKey: "chicken curry" },
      { sort: { createdAt: -1 } }
    );
  });

  it.each([ALICE, BOB])("countGeneratedSince counts only %s's generated recipes since the given time", async (user) => {
    const since = new Date("2026-12-11T05:00:00Z");
    coll("recipes").countDocuments.mockResolvedValueOnce(3);

    await expect(new RecipeData().countGeneratedSince(user, since)).resolves.toBe(3);
    expect(coll("recipes").countDocuments).toHaveBeenCalledWith({
      userId: user,
      source: "generated",
      createdAt: { $gte: since },
    });
  });
});

// ─── ShoppingListData: always scoped by userId ─────────────────────────────────

describe("ShoppingListData is always filtered by userId", () => {
  it("getLists filters by userId, newest first", async () => {
    const c = coll("shoppingLists");
    await new ShoppingListData().getLists(ALICE);
    expect(c.find).toHaveBeenCalledWith({ userId: ALICE });
    expect(c.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  it("getList filters by userId and _id", async () => {
    await new ShoppingListData().getList(ALICE, ID);
    expect(coll("shoppingLists").findOne).toHaveBeenCalledWith({
      userId: ALICE,
      _id: new ObjectId(ID),
    });
  });

  it("updateList filters by userId and _id and sets updatedAt", async () => {
    const items = [{ name: "Milk", amount: 1, unit: "l", checked: true }];
    await new ShoppingListData().updateList(BOB, ID, { items });
    expect(coll("shoppingLists").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: BOB, _id: new ObjectId(ID) },
      { $set: { items, updatedAt: NOW } },
      { returnDocument: "after" }
    );
  });

  it("deleteList filters by userId and _id", async () => {
    await new ShoppingListData().deleteList(ALICE, ID);
    expect(coll("shoppingLists").deleteOne).toHaveBeenCalledWith({
      userId: ALICE,
      _id: new ObjectId(ID),
    });
  });
});
