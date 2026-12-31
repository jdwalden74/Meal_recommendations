import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  data,
  expectNoDataAccess,
  jsonRequest,
  rawRequest,
  setSession,
  signInAs,
  signedOutSessions,
} from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET, PATCH, PUT } from "@/app/api/preferences/route";

const URL = "/api/preferences";
const valid = {
  dietaryRestrictions: ["vegetarian"],
  allergies: [],
  dislikedIngredients: ["olives"],
  cuisinePreferences: ["thai"],
  caloricTarget: 2200,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

describe("preferences: no session → 401", () => {
  for (const [label, session] of signedOutSessions) {
    it(`GET with ${label}`, async () => {
      setSession(session);
      const res = await GET();
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });

    it(`PUT with ${label}`, async () => {
      setSession(session);
      const res = await PUT(jsonRequest(URL, "PUT", valid));
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });

    it(`PATCH with ${label}`, async () => {
      setSession(session);
      const res = await PATCH(jsonRequest(URL, "PATCH", { defaultServings: 2 }));
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });
  }
});

describe("preferences: PUT invalid body → 400", () => {
  const bodies: [string, unknown, string][] = [
    ["dietaryRestrictions not an array", { ...valid, dietaryRestrictions: "vegan" }, "dietaryRestrictions must be an array of strings."],
    ["missing allergies", { ...valid, allergies: undefined }, "allergies must be an array of strings."],
    ["dislikedIngredients null", { ...valid, dislikedIngredients: null }, "dislikedIngredients must be an array of strings."],
    ["cuisinePreferences object", { ...valid, cuisinePreferences: {} }, "cuisinePreferences must be an array of strings."],
    ["caloricTarget 0", { ...valid, caloricTarget: 0 }, "caloricTarget must be a positive number."],
    ["caloricTarget string", { ...valid, caloricTarget: "2000" }, "caloricTarget must be a positive number."],
    ["negative budget", { ...valid, budgetPerWeek: -1 }, "budgetPerWeek must be a non-negative number if provided."],
    ["string budget", { ...valid, budgetPerWeek: "50" }, "budgetPerWeek must be a non-negative number if provided."],
    ["cook time 0", { ...valid, maxCookTimeMinutes: 0 }, "maxCookTimeMinutes must be a positive number if provided."],
    ...[0, 13, 1.5, "2", null].map((defaultServings): [string, unknown, string] => [
      `defaultServings ${JSON.stringify(defaultServings)}`,
      { ...valid, defaultServings },
      "defaultServings must be a whole number from 1 to 12 if provided.",
    ]),
    ...[0, 8, 2.5, "3", null].map((weeklyWorkoutGoal): [string, unknown, string] => [
      `weeklyWorkoutGoal ${JSON.stringify(weeklyWorkoutGoal)}`,
      { ...valid, weeklyWorkoutGoal },
      "weeklyWorkoutGoal must be a whole number from 1 to 7 if provided.",
    ]),
    ...["on", "Adjust", "", null, 1].map((activityCalories): [string, unknown, string] => [
      `activityCalories ${JSON.stringify(activityCalories)}`,
      { ...valid, activityCalories },
      'activityCalories must be "off", "show" or "adjust" if provided.',
    ]),
    ...[0, 101, 50.5, "50", null].map((activityCalorieShare): [string, unknown, string] => [
      `activityCalorieShare ${JSON.stringify(activityCalorieShare)}`,
      { ...valid, activityCalorieShare },
      "activityCalorieShare must be a whole number from 1 to 100 if provided.",
    ]),
    ...[0, 2001, 300.5, "500", null].map((activityCalorieCap): [string, unknown, string] => [
      `activityCalorieCap ${JSON.stringify(activityCalorieCap)}`,
      { ...valid, activityCalorieCap },
      "activityCalorieCap must be a whole number from 1 to 2000 if provided.",
    ]),
  ];

  for (const [label, body, message] of bodies) {
    it(label, async () => {
      const res = await PUT(jsonRequest(URL, "PUT", body));
      expect(res.status).toBe(400);
      expect((await res.json()).errors).toContain(message);
      expectNoDataAccess();
    });
  }

  for (const [label, text] of [
    ["malformed JSON", "{"],
    ["JSON null", "null"],
    ["JSON string", '"hi"'],
  ]) {
    it(label, async () => {
      const res = await PUT(rawRequest(URL, "PUT", text));
      expect(res.status).toBe(400);
      expectNoDataAccess();
    });
  }
});

describe("preferences: valid requests reach the data layer", () => {
  it("GET reads the signed-in user's preferences", async () => {
    data.prefs.getPreferences.mockResolvedValueOnce({ caloricTarget: 2000 } as never);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(data.prefs.getPreferences).toHaveBeenCalledWith("user@example.com");
  });

  it.each([1, 12])("PUT saves defaultServings %i", async (defaultServings) => {
    const res = await PUT(jsonRequest(URL, "PUT", { ...valid, defaultServings }));
    expect(res.status).toBe(200);
    expect(data.prefs.upsertPreferences).toHaveBeenCalledWith("user@example.com", { ...valid, defaultServings });
  });

  it.each([1, 7])("PUT saves weeklyWorkoutGoal %i", async (weeklyWorkoutGoal) => {
    const res = await PUT(jsonRequest(URL, "PUT", { ...valid, weeklyWorkoutGoal }));
    expect(res.status).toBe(200);
    expect(data.prefs.upsertPreferences).toHaveBeenCalledWith("user@example.com", { ...valid, weeklyWorkoutGoal });
  });

  it.each([
    { activityCalories: "off" },
    { activityCalories: "show" },
    { activityCalories: "adjust", activityCalorieShare: 1, activityCalorieCap: 2000 },
    { activityCalories: "adjust", activityCalorieShare: 100, activityCalorieCap: 1 },
  ])("PUT saves the activity calorie setting %o", async (setting) => {
    const res = await PUT(jsonRequest(URL, "PUT", { ...valid, ...setting }));
    expect(res.status).toBe(200);
    expect(data.prefs.upsertPreferences).toHaveBeenCalledWith("user@example.com", { ...valid, ...setting });
  });

  it("PUT saves only known fields for the signed-in user", async () => {
    const res = await PUT(
      jsonRequest(URL, "PUT", { ...valid, budgetPerWeek: 0, userId: "other@example.com", isAdmin: true })
    );
    expect(res.status).toBe(200);
    expect(data.prefs.upsertPreferences).toHaveBeenCalledWith("user@example.com", { ...valid, budgetPerWeek: 0 });
  });
});

describe("preferences: PATCH defaultServings (the meal chat's set_preference)", () => {
  it.each([0, 13, 1.5, "2", null, undefined])("rejects defaultServings %j with 400", async (defaultServings) => {
    const res = await PATCH(jsonRequest(URL, "PATCH", { defaultServings }));
    expect(res.status).toBe(400);
    expect((await res.json()).errors).toEqual(["defaultServings must be a whole number from 1 to 12."]);
    expectNoDataAccess();
  });

  it.each([
    ["malformed JSON", "{"],
    ["JSON null", "null"],
  ])("rejects %s with 400", async (_label, text) => {
    const res = await PATCH(rawRequest(URL, "PATCH", text));
    expect(res.status).toBe(400);
    expectNoDataAccess();
  });

  it("changes only defaultServings for the signed-in user", async () => {
    const updated = { ...valid, defaultServings: 4 };
    data.prefs.setDefaultServings.mockResolvedValueOnce(updated);
    const res = await PATCH(
      jsonRequest(URL, "PATCH", { defaultServings: 4, caloricTarget: 900, userId: "other@example.com" })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(updated);
    expect(data.prefs.setDefaultServings).toHaveBeenCalledWith("user@example.com", 4);
    expect(data.prefs.upsertPreferences).not.toHaveBeenCalled();
  });

  it("returns 404 when the user has no preferences yet", async () => {
    const res = await PATCH(jsonRequest(URL, "PATCH", { defaultServings: 2 }));
    expect(res.status).toBe(404);
  });
});
