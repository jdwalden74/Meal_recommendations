import { expect, vi } from "vitest";

// Shared mocks for API route tests. Test files wire these in with
//   vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
// etc. Nothing here touches MongoDB, Google OAuth or any network.
// `__tests__` starts with "_", which makes it a Next.js private folder: never routed.

type FakeSession = { user?: { email?: string | null } } | null;

const sessionState: { current: FakeSession } = { current: null };

export const getServerSession = vi.fn(async () => sessionState.current);

export function signInAs(email = "user@example.com") {
  sessionState.current = { user: { email } };
}

export function setSession(session: FakeSession) {
  sessionState.current = session;
}

export const nextAuthModule = { getServerSession };
export const authModule = { authOptions: {} };

// One object of vi.fn()s per data-layer class. `new XData()` returns it.
export const data = {
  meals: {
    getUserMealPlans: vi.fn(async () => []),
    getMealPlan: vi.fn(async () => null),
    createMealPlan: vi.fn(async () => ({ insertedId: "plan-1" })),
    updateMealPlanDays: vi.fn(async (): Promise<unknown> => ({ weekStartDate: "2026-12-07", days: [] })),
    upsertDay: vi.fn(async () => ({ ok: 1 })),
  },
  ratings: {
    getRecentRatings: vi.fn(async () => []),
    addRating: vi.fn(async () => ({ ok: 1 })),
  },
  prefs: {
    getPreferences: vi.fn(async () => null),
    upsertPreferences: vi.fn(async () => ({ ok: 1 })),
    setDefaultServings: vi.fn(async (): Promise<unknown> => null),
  },
  chat: {
    getHistory: vi.fn(async () => []),
    addMessage: vi.fn(async () => ({ insertedId: "msg-1" })),
    clearHistory: vi.fn(async () => ({ deletedCount: 0 })),
  },
  recipes: {
    getRecipes: vi.fn(async () => []),
    getRecipe: vi.fn(async (): Promise<unknown> => null),
    getRecipesByIds: vi.fn(async (): Promise<unknown[]> => []),
    createRecipe: vi.fn(async () => ({ insertedId: "recipe-1" })),
    updateRecipe: vi.fn(async (): Promise<unknown> => null),
    deleteRecipe: vi.fn(async () => ({ deletedCount: 0 })),
    findGeneratedByName: vi.fn(async (): Promise<unknown> => null),
    countGeneratedSince: vi.fn(async () => 0),
  },
  templates: {
    getTemplates: vi.fn(async () => []),
    getTemplate: vi.fn(async (): Promise<unknown> => null),
    createTemplate: vi.fn(async () => ({ insertedId: "template-1" })),
    updateTemplate: vi.fn(async (): Promise<unknown> => null),
    deleteTemplate: vi.fn(async () => ({ deletedCount: 0 })),
  },
  sessions: {
    startSession: vi.fn(async () => ({ insertedId: "session-1" })),
    getActiveSession: vi.fn(async (): Promise<unknown> => null),
    replaceExercises: vi.fn(async (): Promise<unknown> => null),
    finishSession: vi.fn(async (): Promise<unknown> => null),
    getSessionsInRange: vi.fn(async (): Promise<unknown[]> => []),
    getLastFinishedWith: vi.fn(async (): Promise<unknown> => null),
  },
  exercises: {
    getExercisesBySlugs: vi.fn(async (): Promise<unknown[]> => []),
    searchExercises: vi.fn(async (): Promise<unknown[]> => []),
    createExercise: vi.fn(async (userId: string, fields: object) => ({ ...fields, slug: "user-1", source: "user", userId })),
    archiveExercise: vi.fn(async (): Promise<unknown> => null),
  },
  activity: {
    upsertDay: vi.fn(async (): Promise<unknown> => null),
    getRange: vi.fn(async (): Promise<unknown[]> => []),
  },
  ingestTokens: {
    findByHash: vi.fn(async (): Promise<unknown> => null),
    createToken: vi.fn(async () => ({ insertedId: "token-1" })),
    getTokens: vi.fn(async (): Promise<unknown[]> => []),
    revokeToken: vi.fn(async () => ({ deletedCount: 0 })),
  },
  lists: {
    getLists: vi.fn(async () => []),
    createList: vi.fn(async () => ({ insertedId: "list-1" })),
    updateList: vi.fn(async (): Promise<unknown> => null),
    deleteList: vi.fn(async () => ({ deletedCount: 0 })),
    getPendingApproval: vi.fn(async (): Promise<unknown> => null),
    decideApproval: vi.fn(async (): Promise<unknown> => null),
  },
};

export const datalayerModule = {
  MealPlanData: function MealPlanData() {
    return data.meals;
  },
  MealRatingData: function MealRatingData() {
    return data.ratings;
  },
  UserPreferencesData: function UserPreferencesData() {
    return data.prefs;
  },
  ChatHistoryData: function ChatHistoryData() {
    return data.chat;
  },
  RecipeData: function RecipeData() {
    return data.recipes;
  },
  ShoppingListData: function ShoppingListData() {
    return data.lists;
  },
  WorkoutTemplateData: function WorkoutTemplateData() {
    return data.templates;
  },
  WorkoutSessionData: function WorkoutSessionData() {
    return data.sessions;
  },
  ExerciseData: function ExerciseData() {
    return data.exercises;
  },
  ActivityData: function ActivityData() {
    return data.activity;
  },
  IngestTokenData: function IngestTokenData() {
    return data.ingestTokens;
  },
};

/** Asserts no data-layer method was called at all. */
export function expectNoDataAccess() {
  for (const group of Object.values(data)) {
    for (const [name, fn] of Object.entries(group)) {
      expect(fn, `data layer ${name} should not be called`).not.toHaveBeenCalled();
    }
  }
}

export function jsonRequest(url: string, method: string, body: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function rawRequest(url: string, method: string, text: string): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: text,
  });
}

export function getRequest(url: string): Request {
  return new Request(`http://localhost${url}`);
}

/** Sessions that must all be treated as signed out. */
export const signedOutSessions: [string, FakeSession][] = [
  ["no session", null],
  ["session without user", {}],
  ["user without email", { user: { email: null } }],
];

/** Bodies `request.json()` can't turn into an object and the error `readJsonObject` returns. */
export const unparseableBodies: [string, string, string][] = [
  ["malformed JSON", "{oops", "Invalid JSON."],
  ["JSON null", "null", "Body must be a JSON object."],
  ["JSON array", "[]", "Body must be a JSON object."],
  ["JSON number", "5", "Body must be a JSON object."],
];
