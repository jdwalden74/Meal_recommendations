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
    updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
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
  ActivityData,
  IngestTokenData,
  ChatHistoryData,
  ExerciseData,
  WorkoutSessionData,
  WorkoutTemplateData,
  MealPlanData,
  MealRatingData,
  RecipeData,
  ShoppingListData,
  UserData,
  UserPreferencesData,
  USER_EXERCISE_SLUG_PREFIX,
} from "../datalayer";
import { SEED_ROWS } from "../workouts/exerciseSeed";
import type { DailyActivityFields, DayMeals, MealRating } from "../interfaces";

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
      { upsert: true, returnDocument: "after", includeResultMetadata: false }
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
      { returnDocument: "after", includeResultMetadata: false }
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
      { upsert: true, returnDocument: "after", includeResultMetadata: false }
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

describe("RecipeData.getRecipesInRange", () => {
  it.each([ALICE, BOB])("lists %s's recipes added or last cooked on the range's days, oldest first", async (user) => {
    await new RecipeData().getRecipesInRange(user, "2026-12-01", "2026-12-31");
    const inRange = { $gte: new Date(2026, 11, 1), $lt: new Date(2027, 0, 1) };
    expect(coll("recipes").find).toHaveBeenCalledWith({ userId: user, $or: [{ createdAt: inRange }, { lastCooked: inRange }] });
    expect(coll("recipes").sort).toHaveBeenCalledWith({ createdAt: 1 });
  });
});

describe("MealRatingData.getRatingsInRange", () => {
  it.each([ALICE, BOB])("lists %s's ratings made from the first day's start to the end of the last day, oldest first", async (user) => {
    await new MealRatingData().getRatingsInRange(user, "2026-12-01", "2026-12-31");
    expect(coll("mealRatings").find).toHaveBeenCalledWith({
      userId: user,
      ratedAt: { $gte: new Date(2026, 11, 1), $lt: new Date(2027, 0, 1) },
    });
    expect(coll("mealRatings").sort).toHaveBeenCalledWith({ ratedAt: 1 });
  });
});

describe("MealPlanData.getPlansInRange", () => {
  it.each([ALICE, BOB])("lists %s's week plans overlapping the range, oldest first", async (user) => {
    await new MealPlanData().getPlansInRange(user, "2026-12-01", "2026-12-31");
    expect(coll("mealPlans").find).toHaveBeenCalledWith({
      userId: user,
      weekStartDate: { $gte: "2026-11-25", $lte: "2026-12-31" }, // a week from Nov 25 ends on Dec 1
    });
    expect(coll("mealPlans").sort).toHaveBeenCalledWith({ weekStartDate: 1 });
  });
});

// ─── MealPlanData.upsertDay ────────────────────────────────────────────────────

describe("MealPlanData.upsertDay and updateMealPlanDays", () => {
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
      { returnDocument: "after", includeResultMetadata: false }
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
      { returnDocument: "after", includeResultMetadata: false }
    );
  });

  it("updateMealPlanDays replaces the days of the user's week and returns the document", async () => {
    const days = [day("2026-12-07")];
    await new MealPlanData().updateMealPlanDays(ALICE, WEEK, days);
    expect(coll("mealPlans").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE, weekStartDate: WEEK },
      { $set: { days, updatedAt: NOW } },
      { returnDocument: "after", includeResultMetadata: false }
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
      { returnDocument: "after", includeResultMetadata: false }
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
  it("getLists filters by userId, newest first, without approval token hashes", async () => {
    const c = coll("shoppingLists");
    await new ShoppingListData().getLists(ALICE);
    expect(c.find).toHaveBeenCalledWith({ userId: ALICE }, { projection: { "approval.tokenHash": 0 } });
    expect(c.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  it("getList filters by userId and _id, without the approval token hash", async () => {
    await new ShoppingListData().getList(ALICE, ID);
    expect(coll("shoppingLists").findOne).toHaveBeenCalledWith(
      { userId: ALICE, _id: new ObjectId(ID) },
      { projection: { "approval.tokenHash": 0 } }
    );
  });

  it("updateList filters by userId and _id, sets updatedAt and returns no approval token hash", async () => {
    const items = [{ name: "Milk", amount: 1, unit: "l", checked: true }];
    await new ShoppingListData().updateList(BOB, ID, { items });
    expect(coll("shoppingLists").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: BOB, _id: new ObjectId(ID) },
      { $set: { items, updatedAt: NOW } },
      { returnDocument: "after", includeResultMetadata: false, projection: { "approval.tokenHash": 0 } }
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

describe("ShoppingListData weekly basket", () => {
  it.each([ALICE, BOB])("getWeeklyBasket filters by userId (%s) and week, without the approval token hash", async (user) => {
    await new ShoppingListData().getWeeklyBasket(user, "2027-01-03");
    expect(coll("shoppingLists").findOne).toHaveBeenCalledWith(
      { userId: user, weekStartDate: "2027-01-03" },
      { projection: { "approval.tokenHash": 0 } }
    );
  });

  it.each([ALICE, BOB])("upsertWeeklyBasket creates the user's (%s) week list only if missing", async (user) => {
    const items = [{ name: "flour", amount: 2, unit: "cup", checked: false }];
    await new ShoppingListData().upsertWeeklyBasket(user, "2027-01-03", { name: "Groceries", items, userId: BOB } as never);
    expect(coll("shoppingLists").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: user, weekStartDate: "2027-01-03" },
      { $setOnInsert: { name: "Groceries", items, userId: user, weekStartDate: "2027-01-03", createdAt: NOW, updatedAt: NOW } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false, projection: { "approval.tokenHash": 0 } }
    );
  });

  it.each([ALICE, BOB])("cancelApproval removes only the pending approval with this token from the user's (%s) list", async (user) => {
    await new ShoppingListData().cancelApproval(user, ID, "a".repeat(64));
    expect(coll("shoppingLists").updateOne).toHaveBeenCalledWith(
      { userId: user, _id: new ObjectId(ID), "approval.tokenHash": "a".repeat(64) },
      { $unset: { approval: "" }, $set: { updatedAt: NOW } }
    );
  });
});

describe("ShoppingListData approval", () => {
  const HASH = "a".repeat(64);
  const EXPIRES = new Date("2026-12-13T12:00:00Z");
  /** A list awaiting approval with HASH, whose token has not expired at NOW. */
  const pending = { _id: new ObjectId(ID), "approval.tokenHash": HASH, "approval.status": "pending", "approval.expiresAt": { $gt: NOW } };

  it.each([ALICE, BOB])("requestApproval sets the approval on the user's (%s) list only if it has none yet", async (user) => {
    await new ShoppingListData().requestApproval(user, ID, HASH, EXPIRES);
    expect(coll("shoppingLists").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: user, _id: new ObjectId(ID), approval: { $exists: false } },
      { $set: { approval: { status: "pending", tokenHash: HASH, expiresAt: EXPIRES }, updatedAt: NOW } },
      { returnDocument: "after", includeResultMetadata: false, projection: { "approval.tokenHash": 0 } }
    );
  });

  it("getPendingApproval finds an unexpired pending list by id and token hash, without the hash", async () => {
    const stored = { _id: new ObjectId(ID), userId: ALICE, approval: { status: "pending", expiresAt: EXPIRES } };
    coll("shoppingLists").findOne.mockResolvedValueOnce(stored);

    expect(await new ShoppingListData().getPendingApproval(ID, HASH)).toBe(stored);
    expect(coll("shoppingLists").findOne).toHaveBeenCalledWith(pending, { projection: { "approval.tokenHash": 0 } });
  });

  it.each(["approved", "rejected"] as const)("decideApproval records %s once and removes the token hash", async (decision) => {
    await new ShoppingListData().decideApproval(ID, HASH, decision);
    expect(coll("shoppingLists").findOneAndUpdate).toHaveBeenCalledWith(
      pending,
      {
        $set: { "approval.status": decision, "approval.decidedAt": NOW, updatedAt: NOW },
        $unset: { "approval.tokenHash": "" },
      },
      { returnDocument: "after", includeResultMetadata: false, projection: { "approval.tokenHash": 0 } }
    );
  });
});

// ─── Workouts ──────────────────────────────────────────────────────────────────

const pushDay = {
  name: "Push day",
  exercises: [{ exerciseSlug: "barbell_bench_press", targetSets: 3, targetReps: "8-12" }],
};

const benchSets = [
  {
    exerciseSlug: "barbell_bench_press",
    exerciseName: "Barbell Bench Press",
    sets: [{ weightKg: 61.235, enteredUnit: "lb" as const, enteredWeight: 135, reps: 8, completed: true }],
  },
];

describe("ExerciseData.getExercisesBySlugs", () => {
  it.each([ALICE, BOB])("finds seed exercises plus %s's own, never another user's", async (user) => {
    await new ExerciseData().getExercisesBySlugs(user, ["squat", "my_curl"]);
    expect(coll("exercises").find).toHaveBeenCalledWith({
      slug: { $in: ["squat", "my_curl"] },
      $or: [{ source: "seed" }, { userId: user }],
    });
  });
});

describe("ExerciseData.searchExercises", () => {
  const ownOrSeed = (user: string) => ({
    $or: [{ source: "seed" }, { source: "user", userId: user, archived: { $ne: true } }],
  });

  it.each([ALICE, BOB])("with no filters finds seed exercises plus %s's own unarchived ones", async (user) => {
    await new ExerciseData().searchExercises(user, {});
    expect(coll("exercises").find).toHaveBeenCalledWith(ownOrSeed(user));
  });

  it.each([
    ["q matches the name anywhere, ignoring case", { q: "curl" }, { name: { $regex: "curl", $options: "i" } }],
    ["q is matched as plain text", { q: "3/4 (sit-up)" }, { name: { $regex: "3/4 \\(sit-up\\)", $options: "i" } }],
    ["muscle matches a main muscle group", { muscle: "biceps" as const }, { primaryMuscles: "biceps" }],
    ["equipment matches exactly", { equipment: "dumbbell" }, { equipment: "dumbbell" }],
  ])("%s", async (_label, search, extraFilter) => {
    await new ExerciseData().searchExercises(ALICE, search);
    expect(coll("exercises").find).toHaveBeenCalledWith({ ...ownOrSeed(ALICE), ...extraFilter });
  });

  it("lists your own exercises first, then by name, at most 100", async () => {
    await new ExerciseData().searchExercises(ALICE, {});
    expect(coll("exercises").sort).toHaveBeenCalledWith({ source: -1, name: 1 });
    expect(coll("exercises").limit).toHaveBeenCalledWith(100);
  });
});

describe("ExerciseData.createExercise", () => {
  const fields = { name: "Cable Curl", kind: "weight_reps" as const, primaryMuscles: ["biceps" as const], secondaryMuscles: [] };

  it("stores the user's exercise under a new user- slug and returns it", async () => {
    const exercise = await new ExerciseData().createExercise(ALICE, fields);
    expect(exercise).toEqual({ ...fields, slug: expect.stringMatching(/^user-[0-9a-f]{24}$/), source: "user", userId: ALICE });
    expect(coll("exercises").insertOne).toHaveBeenCalledWith(exercise);
  });

  it("a userId, slug or source smuggled in the fields cannot override the server's", async () => {
    const sneaky = { ...fields, userId: BOB, slug: "Barbell_Squat", source: "seed" } as typeof fields;
    const exercise = await new ExerciseData().createExercise(ALICE, sneaky);
    expect(exercise).toMatchObject({ userId: ALICE, source: "user", slug: expect.stringMatching(/^user-/) });
  });

  it("gives every new exercise its own slug", async () => {
    const first = await new ExerciseData().createExercise(ALICE, fields);
    const second = await new ExerciseData().createExercise(ALICE, fields);
    expect(first.slug).not.toBe(second.slug);
  });

  it("no seed exercise's slug starts with the user prefix, so own slugs never collide", () => {
    expect(SEED_ROWS.filter((row) => row.id.startsWith(USER_EXERCISE_SLUG_PREFIX))).toEqual([]);
  });
});

describe("ExerciseData.archiveExercise", () => {
  it.each([ALICE, BOB])("archives only %s's own exercise with that slug", async (user) => {
    await new ExerciseData().archiveExercise(user, "user-64b7f0c2a1b2c3d4e5f60718");
    expect(coll("exercises").findOneAndUpdate).toHaveBeenCalledWith(
      { slug: "user-64b7f0c2a1b2c3d4e5f60718", source: "user", userId: user },
      { $set: { archived: true } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  });

  it("returns null when nothing matched (a seed exercise, or another user's)", async () => {
    coll("exercises").findOneAndUpdate.mockResolvedValueOnce(null);
    expect(await new ExerciseData().archiveExercise(ALICE, "Barbell_Squat")).toBeNull();
  });
});

describe("WorkoutTemplateData is always filtered by userId", () => {
  it.each([ALICE, BOB])("getTemplates lists only %s's templates, most recently changed first", async (user) => {
    await new WorkoutTemplateData().getTemplates(user);
    expect(coll("workoutTemplates").find).toHaveBeenCalledWith({ userId: user });
    expect(coll("workoutTemplates").sort).toHaveBeenCalledWith({ updatedAt: -1 });
  });

  it("getTemplate looks up by id and userId", async () => {
    await new WorkoutTemplateData().getTemplate(ALICE, ID);
    expect(coll("workoutTemplates").findOne).toHaveBeenCalledWith({ userId: ALICE, _id: new ObjectId(ID) });
  });

  it("createTemplate stores the session user and server-set dates, whatever the input says", async () => {
    const sneaky = { ...pushDay, userId: BOB, createdAt: new Date(0) } as typeof pushDay;
    await new WorkoutTemplateData().createTemplate(ALICE, sneaky);
    expect(coll("workoutTemplates").insertOne).toHaveBeenCalledWith({
      ...pushDay,
      userId: ALICE,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("updateTemplate sets only name, exercises and updatedAt on the user's template", async () => {
    const sneaky = { ...pushDay, userId: BOB } as typeof pushDay;
    await new WorkoutTemplateData().updateTemplate(ALICE, ID, sneaky);
    expect(coll("workoutTemplates").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE, _id: new ObjectId(ID) },
      { $set: { ...pushDay, updatedAt: NOW } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  });

  it("deleteTemplate deletes only the user's template", async () => {
    await new WorkoutTemplateData().deleteTemplate(BOB, ID);
    expect(coll("workoutTemplates").deleteOne).toHaveBeenCalledWith({ userId: BOB, _id: new ObjectId(ID) });
  });
});

describe("WorkoutSessionData is always filtered by userId", () => {
  const session = { templateId: ID, name: "Push day", date: "2026-12-25", exercises: benchSets };

  it("startSession stores the session user and a server-set startedAt, whatever the input says", async () => {
    const sneaky = { ...session, userId: BOB, startedAt: new Date(0) } as typeof session;
    await new WorkoutSessionData().startSession(ALICE, sneaky);
    expect(coll("workoutSessions").insertOne).toHaveBeenCalledWith({ ...session, userId: ALICE, startedAt: NOW });
  });

  it("getSession looks up by id and userId", async () => {
    await new WorkoutSessionData().getSession(ALICE, ID);
    expect(coll("workoutSessions").findOne).toHaveBeenCalledWith({ userId: ALICE, _id: new ObjectId(ID) });
  });

  it.each([ALICE, BOB])("getActiveSession finds %s's unfinished session", async (user) => {
    await new WorkoutSessionData().getActiveSession(user);
    expect(coll("workoutSessions").findOne).toHaveBeenCalledWith({ userId: user, finishedAt: { $exists: false } });
  });

  it("replaceExercises sets only the exercises of the user's session", async () => {
    await new WorkoutSessionData().replaceExercises(ALICE, ID, benchSets);
    expect(coll("workoutSessions").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: ALICE, _id: new ObjectId(ID) },
      { $set: { exercises: benchSets } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  });

  it("finishSession finishes only the user's unfinished session, at the server time", async () => {
    await new WorkoutSessionData().finishSession(BOB, ID);
    expect(coll("workoutSessions").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: BOB, _id: new ObjectId(ID), finishedAt: { $exists: false } },
      { $set: { finishedAt: NOW } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  });

  it.each([ALICE, BOB])("getLastFinishedWith finds %s's latest finished session with a completed set of that exercise", async (user) => {
    await new WorkoutSessionData().getLastFinishedWith(user, "Barbell_Squat");
    expect(coll("workoutSessions").findOne).toHaveBeenCalledWith(
      {
        userId: user,
        finishedAt: { $exists: true },
        exercises: { $elemMatch: { exerciseSlug: "Barbell_Squat", "sets.completed": true } },
      },
      { sort: { date: -1, startedAt: -1 } }
    );
  });

  it.each([ALICE, BOB])("getFinishedSessionsWith lists %s's latest finished sessions with a completed set of that exercise", async (user) => {
    await new WorkoutSessionData().getFinishedSessionsWith(user, "Barbell_Squat", 50);
    expect(coll("workoutSessions").find).toHaveBeenCalledWith({
      userId: user,
      finishedAt: { $exists: true },
      exercises: { $elemMatch: { exerciseSlug: "Barbell_Squat", "sets.completed": true } },
    });
    expect(coll("workoutSessions").sort).toHaveBeenCalledWith({ date: -1, startedAt: -1 });
    expect(coll("workoutSessions").limit).toHaveBeenCalledWith(50);
  });

  it("finishSession returns null when the session is not the user's or already finished", async () => {
    coll("workoutSessions").findOneAndUpdate.mockResolvedValueOnce(null);
    await expect(new WorkoutSessionData().finishSession(ALICE, ID)).resolves.toBeNull();
  });

  it.each([ALICE, BOB])("getSessionsInRange lists %s's sessions in the date range, newest first", async (user) => {
    await new WorkoutSessionData().getSessionsInRange(user, "2026-12-01", "2026-12-31");
    expect(coll("workoutSessions").find).toHaveBeenCalledWith({
      userId: user,
      date: { $gte: "2026-12-01", $lte: "2026-12-31" },
    });
    expect(coll("workoutSessions").sort).toHaveBeenCalledWith({ date: -1, startedAt: -1 });
  });

  it.each([ALICE, BOB])("getFinishedSessions lists %s's latest finished sessions, newest first, up to the limit", async (user) => {
    await new WorkoutSessionData().getFinishedSessions(user, 20);
    expect(coll("workoutSessions").find).toHaveBeenCalledWith({ userId: user, finishedAt: { $exists: true } });
    expect(coll("workoutSessions").sort).toHaveBeenCalledWith({ date: -1, startedAt: -1 });
    expect(coll("workoutSessions").limit).toHaveBeenCalledWith(20);
  });
});

// ─── ActivityData ──────────────────────────────────────────────────────────────

describe("ActivityData", () => {
  const DATE = "2026-12-10";
  const fields: DailyActivityFields = {
    steps: 8412,
    activeCalories: 520,
    workouts: [{ type: "strength", start: new Date("2026-12-10T18:00:00Z"), durationMinutes: 50, calories: 310 }],
  };
  const UPSERT_OPTIONS = { upsert: true, returnDocument: "after", includeResultMetadata: false };

  it.each([
    [ALICE, "apple_health"],
    [BOB, "apple_health"],
    [ALICE, "app"],
  ] as const)("upsertDay creates or overwrites %s's %s record for that day, stamping receivedAt", async (user, source) => {
    await new ActivityData().upsertDay(user, DATE, source, fields);
    expect(coll("dailyActivity").findOneAndUpdate).toHaveBeenCalledWith(
      { userId: user, date: DATE, source },
      { $set: { ...fields, receivedAt: NOW } },
      UPSERT_OPTIONS
    );
  });

  it("upsertDay ignores userId, date or source smuggled into the fields", async () => {
    const sneaky = { ...fields, userId: BOB, date: "2026-01-01", source: "app" } as DailyActivityFields;
    await new ActivityData().upsertDay(ALICE, DATE, "apple_health", sneaky);
    const [filter, update] = coll("dailyActivity").findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ userId: ALICE, date: DATE, source: "apple_health" });
    expect(update).toEqual({ $set: { ...fields, receivedAt: NOW } });
  });

  it("upsertDay returns the stored record", async () => {
    const stored = { userId: ALICE, date: DATE, source: "apple_health", ...fields, receivedAt: NOW };
    coll("dailyActivity").findOneAndUpdate.mockResolvedValueOnce(stored);
    await expect(new ActivityData().upsertDay(ALICE, DATE, "apple_health", fields)).resolves.toEqual(stored);
  });

  it.each([ALICE, BOB])("getRange lists %s's records from every source in the date range, oldest first", async (user) => {
    await new ActivityData().getRange(user, "2026-12-01", "2026-12-31");
    expect(coll("dailyActivity").find).toHaveBeenCalledWith({
      userId: user,
      date: { $gte: "2026-12-01", $lte: "2026-12-31" },
    });
    expect(coll("dailyActivity").sort).toHaveBeenCalledWith({ date: 1 });
  });

  it("getRange returns an empty list when the user has no activity in the range", async () => {
    await expect(new ActivityData().getRange(ALICE, "2026-12-01", "2026-12-31")).resolves.toEqual([]);
  });
});

// ─── IngestTokenData ───────────────────────────────────────────────────────────

describe("IngestTokenData", () => {
  const HASH = "a".repeat(64);

  it("createToken stores the user, name, hash and a server-set createdAt", async () => {
    await new IngestTokenData().createToken(ALICE, "iPhone Shortcut", HASH);
    expect(coll("ingestTokens").insertOne).toHaveBeenCalledWith({
      userId: ALICE,
      name: "iPhone Shortcut",
      tokenHash: HASH,
      createdAt: NOW,
    });
  });

  it("findByHash looks the token up by its hash alone, since the ingest API has no session", async () => {
    const stored = { userId: ALICE, name: "iPhone", tokenHash: HASH, createdAt: NOW };
    coll("ingestTokens").findOne.mockResolvedValueOnce(stored);
    await expect(new IngestTokenData().findByHash(HASH)).resolves.toEqual(stored);
    expect(coll("ingestTokens").findOne).toHaveBeenCalledWith({ tokenHash: HASH });
  });

  it.each([ALICE, BOB])("getTokens lists %s's tokens newest first, leaving out the hashes", async (user) => {
    await new IngestTokenData().getTokens(user);
    expect(coll("ingestTokens").find).toHaveBeenCalledWith({ userId: user }, { projection: { tokenHash: 0 } });
    expect(coll("ingestTokens").sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  it.each([ALICE, BOB])("revokeToken deletes the token only when it is %s's", async (user) => {
    await new IngestTokenData().revokeToken(user, ID);
    expect(coll("ingestTokens").deleteOne).toHaveBeenCalledWith({ userId: user, _id: new ObjectId(ID) });
  });
});
