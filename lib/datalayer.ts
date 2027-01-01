import type { Document, Filter } from "mongodb";
import { addDays, format, parseISO } from "date-fns";
import clientPromise from "./db";
import {
  User,
  UserPreferences,
  MealPlan,
  DayMeals,
  ChatMessage,
  MealRating,
  Recipe,
  RecipeView,
  ShoppingList,
  BasketDecision,
  Exercise,
  ExerciseSearch,
  NewExerciseFields,
  WorkoutTemplate,
  WorkoutSession,
  SessionExercise,
  ActivitySource,
  DailyActivity,
  DailyActivityFields,
  IngestToken,
} from "./interfaces";
import { MY_COOKBOOK_FILTER } from "./recipeViews";
import { rangeBounds } from "./stats/dateRange";

// ─── Base ──────────────────────────────────────────────────────────────────────

// mongodb 5's findOneAndUpdate wraps the document in { value, ok, ... } unless includeResultMetadata
// is false. Every update here passes false, so it returns the document, or null when nothing
// matched (not the user's, or no longer in the expected state).

const DB_NAME = "meal-recommendation-dev";
const LAST_DAY_OF_WEEK_OFFSET = 6; // a week plan's last day is 6 days after its weekStartDate

/** Base for every data class: each one reads and writes a single collection of `T`. */
class DataLayer<T extends Document> {
  constructor(private readonly collectionName: string) {}

  protected async getCollection() {
    if (!clientPromise) {
      throw new Error("MongoDB client is missing");
    }
    const client = await clientPromise;
    return client.db(DB_NAME).collection<T>(this.collectionName);
  }
}

// ─── Users ─────────────────────────────────────────────────────────────────────

export class UserData extends DataLayer<User> {
  constructor() {
    super("users");
  }

  public async createUser(user: User) {
    const collection = await this.getCollection();
    return collection.insertOne(user);
  }

  public async getUser(email: string) {
    const collection = await this.getCollection();
    return collection.findOne({ email });
  }
}

// ─── User Preferences ──────────────────────────────────────────────────────────

export class UserPreferencesData extends DataLayer<UserPreferences> {
  constructor() {
    super("userPreferences");
  }

  public async getPreferences(userId: string) {
    const collection = await this.getCollection();
    return collection.findOne({ userId });
  }

  /**
   * Creates preferences for a user if none exist, or fully replaces them.
   * The userId and updatedAt are always set server-side.
   */
  public async upsertPreferences(
    userId: string,
    preferences: Omit<UserPreferences, "_id" | "userId" | "updatedAt">
  ) {
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId },
      {
        $set: {
          ...preferences,
          userId,
          updatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after", includeResultMetadata: false }
    );
  }

  /** Changes only defaultServings. Returns the updated preferences, or null when the user has none. */
  public async setDefaultServings(userId: string, defaultServings: number) {
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId },
      { $set: { defaultServings, updatedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }
}

// ─── Meal Plans ────────────────────────────────────────────────────────────────

export class MealPlanData extends DataLayer<MealPlan> {
  constructor() {
    super("mealPlans");
  }

  /** Retrieve the meal plan for a specific week. */
  public async getMealPlan(userId: string, weekStartDate: string) {
    const collection = await this.getCollection();
    return collection.findOne({ userId, weekStartDate });
  }

  /**
   * The user's week plans that overlap `from`..`to` (inclusive, YYYY-MM-DD), oldest first: every
   * week starting up to 6 days before `from`. Days outside the range are left for the caller to drop.
   */
  public async getPlansInRange(userId: string, from: string, to: string) {
    const collection = await this.getCollection();
    const firstWeekStart = format(addDays(parseISO(from), -LAST_DAY_OF_WEEK_OFFSET), "yyyy-MM-dd");
    return collection.find({ userId, weekStartDate: { $gte: firstWeekStart, $lte: to } }).sort({ weekStartDate: 1 }).toArray();
  }

  /** Retrieve all meal plans for a user, newest first. */
  public async getUserMealPlans(userId: string) {
    const collection = await this.getCollection();
    return collection.find({ userId }).sort({ weekStartDate: -1 }).toArray();
  }

  /**
   * Create a brand-new meal plan for a week.
   * Will reject if a plan for that (userId, weekStartDate) already exists.
   */
  public async createMealPlan(plan: Omit<MealPlan, "_id" | "createdAt" | "updatedAt">) {
    const collection = await this.getCollection();
    const now = new Date();
    return collection.insertOne({ ...plan, createdAt: now, updatedAt: now });
  }

  /**
   * Replace the days array of an existing meal plan.
   * Used when the LLM proposes changes that need to be persisted.
   */
  public async updateMealPlanDays(
    userId: string,
    weekStartDate: string,
    days: DayMeals[]
  ) {
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, weekStartDate },
      { $set: { days, updatedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }

  /**
   * Insert or replace a single day within a week's meal plan.
   * If the week plan doesn't exist yet, creates it with just this one day.
   * Used by the PATCH endpoint so LLM actions can target a single day.
   */
  public async upsertDay(userId: string, weekStartDate: string, day: DayMeals) {
    const collection = await this.getCollection();
    const existing = await collection.findOne({ userId, weekStartDate });

    if (!existing) {
      const now = new Date();
      return collection.insertOne({
        userId,
        weekStartDate,
        days: [day],
        createdAt: now,
        updatedAt: now,
      });
    }

    // Replace the matching date entry or append if not present
    const dayExists = existing.days.some((d) => d.date === day.date);
    const updatedDays = dayExists
      ? existing.days.map((d) => (d.date === day.date ? day : d))
      : [...existing.days, day];

    return collection.findOneAndUpdate(
      { userId, weekStartDate },
      { $set: { days: updatedDays, updatedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }
}

// ─── Chat History ──────────────────────────────────────────────────────────────

export class ChatHistoryData extends DataLayer<ChatMessage> {
  constructor() {
    super("chatHistory");
  }

  /**
   * Fetch the most recent messages for a user (ascending order for LLM context).
   * Default limit keeps context windows manageable.
   */
  public async getHistory(userId: string, limit = 50) {
    const collection = await this.getCollection();
    return collection
      .find({ userId })
      .sort({ timestamp: 1 })
      .limit(limit)
      .toArray();
  }

  /** Append a single message to the conversation history. */
  public async addMessage(message: Omit<ChatMessage, "_id" | "timestamp">) {
    const collection = await this.getCollection();
    return collection.insertOne({ ...message, timestamp: new Date() });
  }

  /** Wipe the full conversation history for a user (e.g. "start over"). */
  public async clearHistory(userId: string) {
    const collection = await this.getCollection();
    return collection.deleteMany({ userId });
  }
}

// ─── Meal Ratings ──────────────────────────────────────────────────────────────

export class MealRatingData extends DataLayer<MealRating> {
  constructor() {
    super("mealRatings");
  }

  /** Insert or replace a rating for a (userId, mealId) pair. */
  public async addRating(rating: MealRating) {
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId: rating.userId, mealId: rating.mealId },
      { $set: { ...rating, ratedAt: new Date() } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false }
    );
  }

  /** Return the most recent ratings for a user, newest first. */
  public async getRecentRatings(userId: string, limit = 30) {
    const collection = await this.getCollection();
    return collection
      .find({ userId })
      .sort({ ratedAt: -1 })
      .limit(limit)
      .toArray();
  }

  /** The user's ratings made on the days `from` to `to` (inclusive, YYYY-MM-DD, server time), oldest first. */
  public async getRatingsInRange(userId: string, from: string, to: string) {
    const collection = await this.getCollection();
    const { start, end } = rangeBounds({ from, to });
    return collection.find({ userId, ratedAt: { $gte: start, $lt: end } }).sort({ ratedAt: 1 }).toArray();
  }

  /** Return the mean rating across all ratings for a specific meal. */
  public async getAverageRating(userId: string, mealId: string) {
    const collection = await this.getCollection();
    const result = await collection
      .aggregate<{ avg: number }>([
        { $match: { userId, mealId } },
        { $group: { _id: null, avg: { $avg: "$rating" } } },
      ])
      .toArray();
    return result[0]?.avg ?? null;
  }
}

// ─── Recipes ───────────────────────────────────────────────────────────────────

export class RecipeData extends DataLayer<Recipe> {
  constructor() {
    super("recipes");
  }

  /** List a user's recipes with optional search/tag/favorites/view filtering (no view = all). */
  public async getRecipes(
    userId: string,
    opts: { search?: string; tag?: string; favoritesOnly?: boolean; view?: RecipeView } = {}
  ) {
    const collection = await this.getCollection();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filter: Record<string, any> = { userId };
    if (opts.favoritesOnly) filter.isFavorite = true;
    if (opts.tag) filter.tags = opts.tag;
    if (opts.search) filter.title = { $regex: opts.search, $options: "i" };
    if (opts.view === "mine") Object.assign(filter, MY_COOKBOOK_FILTER);
    if (opts.view === "generated") filter.source = "generated";
    return collection.find(filter).sort({ createdAt: -1 }).toArray();
  }

  /** Fetch a single recipe by id, scoped to the user. */
  public async getRecipe(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOne({ userId, _id: new ObjectId(id) });
  }

  /** Fetch the user's recipes with the given ids; ids that aren't valid ObjectIds are skipped. */
  public async getRecipesByIds(userId: string, ids: string[]) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    const objectIds = ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
    return collection.find({ userId, _id: { $in: objectIds } }).toArray();
  }

  /** The user's recipes added or last cooked on the days `from` to `to` (inclusive, YYYY-MM-DD, server time), oldest first. */
  public async getRecipesInRange(userId: string, from: string, to: string) {
    const collection = await this.getCollection();
    const { start, end } = rangeBounds({ from, to });
    const inRange = { $gte: start, $lt: end };
    return collection.find({ userId, $or: [{ createdAt: inRange }, { lastCooked: inRange }] }).sort({ createdAt: 1 }).toArray();
  }

  /** The user's newest recipe generated for a meal with this name key (see recipeNameKey). */
  public async findGeneratedByName(userId: string, nameKey: string) {
    const collection = await this.getCollection();
    return collection.findOne({ userId, source: "generated", nameKey }, { sort: { createdAt: -1 } });
  }

  /** How many recipes the user has generated since `since`, for the daily cap. */
  public async countGeneratedSince(userId: string, since: Date) {
    const collection = await this.getCollection();
    return collection.countDocuments({ userId, source: "generated", createdAt: { $gte: since } });
  }

  /** Create a new recipe. */
  public async createRecipe(recipe: Omit<Recipe, "_id" | "createdAt" | "updatedAt">) {
    const collection = await this.getCollection();
    const now = new Date();
    return collection.insertOne({ ...recipe, createdAt: now, updatedAt: now });
  }

  /** Replace all mutable fields of a recipe. */
  public async updateRecipe(
    userId: string,
    id: string,
    updates: Partial<Omit<Recipe, "_id" | "userId" | "createdAt">>
  ) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, _id: new ObjectId(id) },
      { $set: { ...updates, updatedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }

  /** Delete a recipe, ensuring it belongs to the user. */
  public async deleteRecipe(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.deleteOne({ userId, _id: new ObjectId(id) });
  }
}

// ─── Shopping Lists ────────────────────────────────────────────────────────────

// An approval link's token hash never leaves the data layer.
const APPROVAL_PROJECTION = { "approval.tokenHash": 0 };

export class ShoppingListData extends DataLayer<ShoppingList> {
  constructor() {
    super("shoppingLists");
  }

  /** List all shopping lists for a user, newest first. */
  public async getLists(userId: string) {
    const collection = await this.getCollection();
    return collection.find({ userId }, { projection: APPROVAL_PROJECTION }).sort({ createdAt: -1 }).toArray();
  }

  /** Fetch a single shopping list by id, scoped to the user. */
  public async getList(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOne({ userId, _id: new ObjectId(id) }, { projection: APPROVAL_PROJECTION });
  }

  /** The user's weekly basket for the week starting weekStartDate, or null. */
  public async getWeeklyBasket(userId: string, weekStartDate: string) {
    const collection = await this.getCollection();
    return collection.findOne({ userId, weekStartDate }, { projection: APPROVAL_PROJECTION });
  }

  /**
   * The user's basket for the week, created from `basket` if there is none yet. One per week:
   * scripts/init-db.ts adds a unique index, so overlapping runs get the same list.
   */
  public async upsertWeeklyBasket(userId: string, weekStartDate: string, basket: Pick<ShoppingList, "name" | "items">) {
    const collection = await this.getCollection();
    const now = new Date();
    return collection.findOneAndUpdate(
      { userId, weekStartDate },
      { $setOnInsert: { ...basket, userId, weekStartDate, createdAt: now, updatedAt: now } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false, projection: APPROVAL_PROJECTION }
    );
  }

  /** Create a new shopping list. */
  public async createList(list: Omit<ShoppingList, "_id" | "createdAt" | "updatedAt">) {
    const collection = await this.getCollection();
    const now = new Date();
    return collection.insertOne({ ...list, createdAt: now, updatedAt: now });
  }

  /** Update a shopping list's name or items. */
  public async updateList(
    userId: string,
    id: string,
    updates: Partial<Pick<ShoppingList, "name" | "items">>
  ) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, _id: new ObjectId(id) },
      { $set: { ...updates, updatedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false, projection: APPROVAL_PROJECTION }
    );
  }

  /** Delete a shopping list. */
  public async deleteList(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.deleteOne({ userId, _id: new ObjectId(id) });
  }

  /**
   * Sends the list for approval, once: null when it isn't the user's or was already sent. The
   * check and the write are one update, so two overlapping sends can't both win.
   */
  public async requestApproval(userId: string, id: string, tokenHash: string, expiresAt: Date) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, _id: new ObjectId(id), approval: { $exists: false } },
      { $set: { approval: { status: "pending", tokenHash, expiresAt }, updatedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false, projection: APPROVAL_PROJECTION }
    );
  }

  /** Withdraws the pending approval with this token, e.g. when its email couldn't be sent, so the list can be sent again. */
  public async cancelApproval(userId: string, id: string, tokenHash: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.updateOne(
      { userId, _id: new ObjectId(id), "approval.tokenHash": tokenHash },
      { $unset: { approval: "" }, $set: { updatedAt: new Date() } }
    );
  }

  /**
   * The list awaiting approval with this token, or null once the token is wrong, used or expired.
   * Not filtered by userId: the emailed link has no session, so the token says whose list it is.
   */
  public async getPendingApproval(id: string, tokenHash: string) {
    const collection = await this.getCollection();
    return collection.findOne(await pendingApprovalFilter(id, tokenHash), { projection: APPROVAL_PROJECTION });
  }

  /** Approves or rejects the list once: the token stops working. null like getPendingApproval. */
  public async decideApproval(id: string, tokenHash: string, decision: BasketDecision) {
    const collection = await this.getCollection();
    const now = new Date();
    return collection.findOneAndUpdate(
      await pendingApprovalFilter(id, tokenHash),
      {
        $set: { "approval.status": decision, "approval.decidedAt": now, updatedAt: now },
        $unset: { "approval.tokenHash": "" },
      },
      { returnDocument: "after", includeResultMetadata: false, projection: APPROVAL_PROJECTION }
    );
  }
}

async function pendingApprovalFilter(id: string, tokenHash: string): Promise<Filter<ShoppingList>> {
  const { ObjectId } = await import("mongodb");
  return {
    _id: new ObjectId(id),
    "approval.tokenHash": tokenHash,
    "approval.status": "pending",
    "approval.expiresAt": { $gt: new Date() },
  };
}

// ─── Workouts ──────────────────────────────────────────────────────────────────

/** Seed slugs are free-exercise-db ids, which never start with this (tested in datalayer.test.ts). */
export const USER_EXERCISE_SLUG_PREFIX = "user-";
const MAX_EXERCISE_RESULTS = 100;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class ExerciseData extends DataLayer<Exercise> {
  constructor() {
    super("exercises");
  }

  /** Seed exercises plus the user's own, with these slugs (e.g. to snapshot names into a session). */
  public async getExercisesBySlugs(userId: string, slugs: string[]) {
    const collection = await this.getCollection();
    return collection.find({ slug: { $in: slugs }, $or: [{ source: "seed" }, { userId }] }).toArray();
  }

  /**
   * The library search: seed exercises plus the user's own unarchived ones, own first, then by name.
   * `q` matches anywhere in the name, ignoring case; `muscle` matches a main muscle group.
   */
  public async searchExercises(userId: string, { q, muscle, equipment }: ExerciseSearch) {
    const collection = await this.getCollection();
    const filter: Filter<Exercise> = {
      $or: [{ source: "seed" }, { source: "user", userId, archived: { $ne: true } }],
    };
    if (q) filter.name = { $regex: escapeRegex(q), $options: "i" };
    if (muscle) filter.primaryMuscles = muscle;
    if (equipment) filter.equipment = equipment;
    // "user" sorts after "seed", so descending source puts the user's own exercises first.
    return collection.find(filter).sort({ source: -1, name: 1 }).limit(MAX_EXERCISE_RESULTS).toArray();
  }

  /** Creates the user's own exercise under a new slug that no seed exercise can have. */
  public async createExercise(userId: string, fields: NewExerciseFields) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    const exercise: Exercise = {
      ...fields,
      slug: `${USER_EXERCISE_SLUG_PREFIX}${new ObjectId().toHexString()}`,
      source: "user",
      userId,
    };
    await collection.insertOne(exercise);
    return exercise;
  }

  /** Archives the user's own exercise (history keeps its slug). Returns it, or null when none matched. */
  public async archiveExercise(userId: string, slug: string) {
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { slug, source: "user", userId },
      { $set: { archived: true } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }
}

export class WorkoutTemplateData extends DataLayer<WorkoutTemplate> {
  constructor() {
    super("workoutTemplates");
  }

  /** The user's templates, most recently changed first. */
  public async getTemplates(userId: string) {
    const collection = await this.getCollection();
    return collection.find({ userId }).sort({ updatedAt: -1 }).toArray();
  }

  public async getTemplate(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOne({ userId, _id: new ObjectId(id) });
  }

  public async createTemplate(userId: string, template: Pick<WorkoutTemplate, "name" | "exercises">) {
    const collection = await this.getCollection();
    const now = new Date();
    return collection.insertOne({ ...template, userId, createdAt: now, updatedAt: now });
  }

  /** Replaces the template's name and exercises. Returns the updated template, or null when not the user's. */
  public async updateTemplate(userId: string, id: string, template: Pick<WorkoutTemplate, "name" | "exercises">) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, _id: new ObjectId(id) },
      { $set: { name: template.name, exercises: template.exercises, updatedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }

  public async deleteTemplate(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.deleteOne({ userId, _id: new ObjectId(id) });
  }
}

/** The user's finished sessions where they completed a set of this exercise. */
function finishedWith(userId: string, exerciseSlug: string): Filter<WorkoutSession> {
  return {
    userId,
    finishedAt: { $exists: true },
    exercises: { $elemMatch: { exerciseSlug, "sets.completed": true } },
  };
}

export class WorkoutSessionData extends DataLayer<WorkoutSession> {
  constructor() {
    super("workoutSessions");
  }

  public async startSession(
    userId: string,
    session: Pick<WorkoutSession, "templateId" | "name" | "date" | "exercises">
  ) {
    const collection = await this.getCollection();
    return collection.insertOne({ ...session, userId, startedAt: new Date() });
  }

  public async getSession(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOne({ userId, _id: new ObjectId(id) });
  }

  /** The user's unfinished session, if any (there is only one at a time). */
  public async getActiveSession(userId: string) {
    const collection = await this.getCollection();
    return collection.findOne({ userId, finishedAt: { $exists: false } });
  }

  /** Saves the session's exercises and sets. Returns the updated session, or null when not the user's. */
  public async replaceExercises(userId: string, id: string, exercises: SessionExercise[]) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, _id: new ObjectId(id) },
      { $set: { exercises } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }

  /** Marks an unfinished session finished. Returns it, or null when not the user's or already finished. */
  public async finishSession(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, _id: new ObjectId(id), finishedAt: { $exists: false } },
      { $set: { finishedAt: new Date() } },
      { returnDocument: "after", includeResultMetadata: false }
    );
  }

  /**
   * The user's latest finished session where they completed a set of this exercise, or null
   * (prefill, design §5.3). A finished session where the exercise was skipped doesn't count.
   */
  public async getLastFinishedWith(userId: string, exerciseSlug: string) {
    const collection = await this.getCollection();
    return collection.findOne(finishedWith(userId, exerciseSlug), { sort: { date: -1, startedAt: -1 } });
  }

  /** The user's latest `limit` finished sessions with a completed set of this exercise, newest first (progress, design §5.5). */
  public async getFinishedSessionsWith(userId: string, exerciseSlug: string, limit: number) {
    const collection = await this.getCollection();
    return collection.find(finishedWith(userId, exerciseSlug)).sort({ date: -1, startedAt: -1 }).limit(limit).toArray();
  }

  /** The user's latest `limit` finished sessions, newest first (history, design §5.4). */
  public async getFinishedSessions(userId: string, limit: number) {
    const collection = await this.getCollection();
    return collection
      .find({ userId, finishedAt: { $exists: true } })
      .sort({ date: -1, startedAt: -1 })
      .limit(limit)
      .toArray();
  }

  /** The user's sessions dated from `from` to `to` (inclusive, YYYY-MM-DD), newest first. */
  public async getSessionsInRange(userId: string, from: string, to: string) {
    const collection = await this.getCollection();
    return collection.find({ userId, date: { $gte: from, $lte: to } }).sort({ date: -1, startedAt: -1 }).toArray();
  }
}

// ─── Daily activity ────────────────────────────────────────────────────────────

export class ActivityData extends DataLayer<DailyActivity> {
  constructor() {
    super("dailyActivity");
  }

  /** Creates or overwrites the user's record for one day from one source, so a re-send replaces it. */
  public async upsertDay(userId: string, date: string, source: ActivitySource, { steps, activeCalories, workouts }: DailyActivityFields) {
    const collection = await this.getCollection();
    return collection.findOneAndUpdate(
      { userId, date, source },
      { $set: { steps, activeCalories, workouts, receivedAt: new Date() } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false }
    );
  }

  /** The user's records dated from `from` to `to` (inclusive, YYYY-MM-DD), every source, oldest first. */
  public async getRange(userId: string, from: string, to: string) {
    const collection = await this.getCollection();
    return collection.find({ userId, date: { $gte: from, $lte: to } }).sort({ date: 1 }).toArray();
  }
}

// ─── Activity ingest tokens ────────────────────────────────────────────────────

export class IngestTokenData extends DataLayer<IngestToken> {
  constructor() {
    super("ingestTokens");
  }

  public async createToken(userId: string, name: string, tokenHash: string) {
    const collection = await this.getCollection();
    return collection.insertOne({ userId, name, tokenHash, createdAt: new Date() });
  }

  /**
   * The token with this hash, or null. The one lookup not filtered by userId: the ingest API has no
   * session, so the token is what says whose activity it is.
   */
  public async findByHash(tokenHash: string) {
    const collection = await this.getCollection();
    return collection.findOne({ tokenHash });
  }

  /** The user's tokens, newest first, without their hashes. */
  public async getTokens(userId: string) {
    const collection = await this.getCollection();
    return collection.find({ userId }, { projection: { tokenHash: 0 } }).sort({ createdAt: -1 }).toArray();
  }

  /** Deletes the token, so it stops working at once. deletedCount is 0 when it isn't the user's. */
  public async revokeToken(userId: string, id: string) {
    const { ObjectId } = await import("mongodb");
    const collection = await this.getCollection();
    return collection.deleteOne({ userId, _id: new ObjectId(id) });
  }
}
