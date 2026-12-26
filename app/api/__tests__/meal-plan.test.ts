import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  data,
  expectNoDataAccess,
  getRequest,
  jsonRequest,
  rawRequest,
  setSession,
  signInAs,
  signedOutSessions,
} from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET, PATCH, POST, PUT } from "@/app/api/meal-plan/route";
import { POST as placeRecipe } from "@/app/api/meal-plan/recipe/route";

const URL = "/api/meal-plan";
const RECIPE_URL = "/api/meal-plan/recipe";

const validMeal = {
  id: "m1",
  name: "Oats",
  type: "breakfast",
  time: "8:00 AM",
  image: "",
  nutrition: { calories: 300, protein: 10, carbs: 50, fat: 5 },
};
const validDay = { date: "2026-12-07", status: "planned", meals: [validMeal] };
const validWeek = { weekStartDate: "2026-12-07", days: [validDay] };
const week = (meal: unknown) => ({ weekStartDate: "2026-12-07", days: [{ ...validDay, meals: [meal] }] });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

describe("meal-plan: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET", () => GET(getRequest(`${URL}?week=2026-12-07`))],
    ["POST", () => POST(jsonRequest(URL, "POST", validWeek))],
    ["PUT", () => PUT(jsonRequest(URL, "PUT", validWeek))],
    ["PATCH", () => PATCH(jsonRequest(URL, "PATCH", { weekStartDate: "2026-12-07", day: validDay }))],
  ];

  for (const [method, call] of calls) {
    for (const [label, session] of signedOutSessions) {
      it(`${method} with ${label}`, async () => {
        setSession(session);
        const res = await call();
        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({ error: "Unauthorized." });
        expectNoDataAccess();
      });
    }
  }
});

describe("meal-plan: GET validation", () => {
  it("rejects a malformed week param with 400", async () => {
    const res = await GET(getRequest(`${URL}?week=12/07/2026`));
    expect(res.status).toBe(400);
    expectNoDataAccess();
  });

  it("reads the signed-in user's plan for a valid week", async () => {
    data.meals.getMealPlan.mockResolvedValueOnce({ weekStartDate: "2026-12-07", days: [] } as never);
    const res = await GET(getRequest(`${URL}?week=2026-12-07`));
    expect(res.status).toBe(200);
    expect(data.meals.getMealPlan).toHaveBeenCalledWith("user@example.com", "2026-12-07");
  });
});

// Invalid bodies shared by POST and PUT (both take { weekStartDate, days }).
const invalidWeekBodies: [string, unknown][] = [
  ["null body", null],
  ["missing weekStartDate", { days: [validDay] }],
  ["non-ISO weekStartDate", { weekStartDate: "Dec 7", days: [validDay] }],
  ["missing days", { weekStartDate: "2026-12-07" }],
  ["days not an array", { weekStartDate: "2026-12-07", days: validDay }],
  ["empty days", { weekStartDate: "2026-12-07", days: [] }],
  ["day with bad status", { weekStartDate: "2026-12-07", days: [{ ...validDay, status: "done" }] }],
  ["day with bad date", { weekStartDate: "2026-12-07", days: [{ ...validDay, date: "tomorrow" }] }],
  ["day with impossible date", { weekStartDate: "2026-12-07", days: [{ ...validDay, date: "2026-02-30" }] }],
  ["impossible weekStartDate", { weekStartDate: "2026-13-45", days: [validDay] }],
  ["meal with wrong-typed calories", week({ ...validMeal, nutrition: { ...validMeal.nutrition, calories: "300" } })],
  ["meal with unknown type", week({ ...validMeal, type: "brunch" })],
  ["meal with negative calories", week({ ...validMeal, nutrition: { ...validMeal.nutrition, calories: -300 } })],
];

for (const [method, handler] of [
  ["POST", POST],
  ["PUT", PUT],
] as const) {
  describe(`meal-plan: ${method} invalid body → 400`, () => {
    for (const [label, body] of invalidWeekBodies) {
      it(label, async () => {
        const res = await handler(jsonRequest(URL, method, body));
        expect(res.status).toBe(400);
        expect(await res.json()).toHaveProperty("error");
        expectNoDataAccess();
      });
    }

    it("malformed JSON", async () => {
      const res = await handler(rawRequest(URL, method, "{not json"));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Invalid JSON." });
      expectNoDataAccess();
    });

    it("reports every invalid day index", async () => {
      const bad = { ...validDay, status: "x" };
      const res = await handler(jsonRequest(URL, method, { weekStartDate: "2026-12-07", days: [bad, validDay, bad] }));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Invalid day entries at index: 0, 2." });
      expectNoDataAccess();
    });
  });
}

describe("meal-plan: valid bodies reach the data layer", () => {
  it("POST creates the plan for the signed-in user", async () => {
    const res = await POST(jsonRequest(URL, "POST", validWeek));
    expect(res.status).toBe(201);
    expect(data.meals.createMealPlan).toHaveBeenCalledWith({
      userId: "user@example.com",
      weekStartDate: "2026-12-07",
      days: [validDay],
    });
  });

  it("PUT updates the signed-in user's plan", async () => {
    const res = await PUT(jsonRequest(URL, "PUT", validWeek));
    expect(res.status).toBe(200);
    expect(data.meals.updateMealPlanDays).toHaveBeenCalledWith("user@example.com", "2026-12-07", [validDay]);
  });

  it("PUT a week with no plan (nothing matched) → 404", async () => {
    data.meals.updateMealPlanDays.mockResolvedValueOnce(null);
    const res = await PUT(jsonRequest(URL, "PUT", validWeek));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No meal plan found for week 2026-12-07." });
  });

  it("PATCH upserts one day for the signed-in user", async () => {
    const res = await PATCH(jsonRequest(URL, "PATCH", { weekStartDate: "2026-12-07", day: validDay }));
    expect(res.status).toBe(200);
    expect(data.meals.upsertDay).toHaveBeenCalledWith("user@example.com", "2026-12-07", validDay);
  });
});

describe("meal-plan: unknown fields are dropped before saving", () => {
  const dayWithExtras = {
    ...validDay,
    userId: "someone-else",
    meals: [{ ...validMeal, $set: { admin: true }, nutrition: { ...validMeal.nutrition, sugar: 9 } }],
  };

  it("POST", async () => {
    await POST(jsonRequest(URL, "POST", { weekStartDate: "2026-12-07", days: [dayWithExtras] }));
    expect(data.meals.createMealPlan).toHaveBeenCalledWith(expect.objectContaining({ days: [validDay] }));
  });

  it("PUT", async () => {
    await PUT(jsonRequest(URL, "PUT", { weekStartDate: "2026-12-07", days: [dayWithExtras] }));
    expect(data.meals.updateMealPlanDays).toHaveBeenCalledWith("user@example.com", "2026-12-07", [validDay]);
  });

  it("PATCH", async () => {
    await PATCH(jsonRequest(URL, "PATCH", { weekStartDate: "2026-12-07", day: dayWithExtras }));
    expect(data.meals.upsertDay).toHaveBeenCalledWith("user@example.com", "2026-12-07", validDay);
  });
});

describe("meal-plan: PATCH invalid body → 400", () => {
  const bodies: [string, unknown][] = [
    ["null body", null],
    ["missing weekStartDate", { day: validDay }],
    ["bad weekStartDate", { weekStartDate: "2026-7-1", day: validDay }],
    ["missing day", { weekStartDate: "2026-12-07" }],
    ["day is an array", { weekStartDate: "2026-12-07", day: [validDay] }],
    ["day with meals not an array", { weekStartDate: "2026-12-07", day: { ...validDay, meals: {} } }],
    ["meal missing nutrition", { weekStartDate: "2026-12-07", day: week({ ...validMeal, nutrition: undefined }).days[0] }],
  ];

  for (const [label, body] of bodies) {
    it(label, async () => {
      const res = await PATCH(jsonRequest(URL, "PATCH", body));
      expect(res.status).toBe(400);
      expectNoDataAccess();
    });
  }

  it("malformed JSON", async () => {
    const res = await PATCH(rawRequest(URL, "PATCH", "nope"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON." });
    expectNoDataAccess();
  });
});

// ─── Meals linked to cookbook recipes ──────────────────────────────────────────

const CHILI_ID = "64b7f0c2a1b2c3d4e5f60718";
const chiliMacros = { calories: 550, protein: 35, carbs: 45, fat: 18 };
const chili = { _id: CHILI_ID, title: "Chili", photoUrl: "https://abc.public.blob.vercel-storage.com/c.jpg", macros: chiliMacros };
const linkedDinner = { ...validMeal, id: "m2", type: "dinner", name: "Old chili name", recipeId: CHILI_ID };
const planWith = (meal: unknown) => ({ weekStartDate: "2026-12-07", days: [{ ...validDay, meals: [meal] }] });

describe("meal-plan: GET shows linked recipes", () => {
  it("shows a linked meal with its recipe's current name and macros, read for the signed-in user", async () => {
    data.meals.getMealPlan.mockResolvedValueOnce(planWith(linkedDinner) as never);
    data.recipes.getRecipesByIds.mockResolvedValueOnce([chili]);
    const res = await GET(getRequest(`${URL}?week=2026-12-07`));
    expect(res.status).toBe(200);
    expect(data.recipes.getRecipesByIds).toHaveBeenCalledWith("user@example.com", [CHILI_ID]);
    expect((await res.json()).days[0].meals[0]).toEqual({ ...linkedDinner, name: "Chili", nutrition: chiliMacros });
  });

  it("keeps the copied values and drops the link when the recipe was deleted", async () => {
    data.meals.getMealPlan.mockResolvedValueOnce(planWith(linkedDinner) as never);
    const res = await GET(getRequest(`${URL}?week=2026-12-07`));
    expect((await res.json()).days[0].meals[0]).toStrictEqual({ ...validMeal, id: "m2", type: "dinner", name: "Old chili name" });
  });

  it("links meals in every plan when listing all weeks", async () => {
    data.meals.getUserMealPlans.mockResolvedValueOnce([planWith(linkedDinner), planWith(validMeal)] as never);
    data.recipes.getRecipesByIds.mockResolvedValueOnce([chili]);
    const res = await GET(getRequest(URL));
    const plans = await res.json();
    expect(plans[0].days[0].meals[0].name).toBe("Chili");
    expect(plans[1].days[0].meals[0]).toEqual(validMeal);
  });

  it("does not look up recipes when no meal is linked", async () => {
    data.meals.getMealPlan.mockResolvedValueOnce(planWith(validMeal) as never);
    await GET(getRequest(`${URL}?week=2026-12-07`));
    expect(data.recipes.getRecipesByIds).not.toHaveBeenCalled();
  });
});

const placement = { recipeId: CHILI_ID, weekStartDate: "2026-12-07", date: "2026-12-07", mealType: "dinner" };

describe("meal-plan/recipe: no session → 401", () => {
  for (const [label, session] of signedOutSessions) {
    it(`POST with ${label}`, async () => {
      setSession(session);
      const res = await placeRecipe(jsonRequest(RECIPE_URL, "POST", placement));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized." });
      expectNoDataAccess();
    });
  }
});

describe("meal-plan/recipe: invalid body → 400", () => {
  const invalid: [string, () => Request][] = [
    ["malformed JSON", () => rawRequest(RECIPE_URL, "POST", "{x")],
    ["null body", () => jsonRequest(RECIPE_URL, "POST", null)],
    ["recipeId not an id", () => jsonRequest(RECIPE_URL, "POST", { ...placement, recipeId: "chili" })],
    ["bad weekStartDate", () => jsonRequest(RECIPE_URL, "POST", { ...placement, weekStartDate: "Dec 7" })],
    ["date outside the week", () => jsonRequest(RECIPE_URL, "POST", { ...placement, date: "2026-12-14" })],
    ["unknown meal type", () => jsonRequest(RECIPE_URL, "POST", { ...placement, mealType: "brunch" })],
  ];

  it.each(invalid)("%s", async (_label, request) => {
    const res = await placeRecipe(request());
    expect(res.status).toBe(400);
    expectNoDataAccess();
  });
});

describe("meal-plan/recipe: placing a recipe", () => {
  it("404s when the recipe isn't the signed-in user's, without touching the plan", async () => {
    const res = await placeRecipe(jsonRequest(RECIPE_URL, "POST", placement));
    expect(res.status).toBe(404);
    expect(data.recipes.getRecipe).toHaveBeenCalledWith("user@example.com", CHILI_ID);
    expect(data.meals.upsertDay).not.toHaveBeenCalled();
  });

  it("puts the recipe in the slot for the signed-in user, ignoring a body userId", async () => {
    data.recipes.getRecipe.mockResolvedValueOnce(chili);
    data.meals.getMealPlan.mockResolvedValueOnce(planWith({ ...validMeal, type: "dinner" }) as never);
    const res = await placeRecipe(
      jsonRequest(RECIPE_URL, "POST", { ...placement, userId: "someone-else@example.com" })
    );

    const expectedDay = {
      ...validDay,
      meals: [{ ...validMeal, type: "dinner", name: "Chili", image: chili.photoUrl, nutrition: chiliMacros, recipeId: CHILI_ID }],
    };
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expectedDay);
    expect(data.meals.getMealPlan).toHaveBeenCalledWith("user@example.com", "2026-12-07");
    expect(data.meals.upsertDay).toHaveBeenCalledWith("user@example.com", "2026-12-07", expectedDay);
  });

  it("creates the day when the week has no plan yet", async () => {
    data.recipes.getRecipe.mockResolvedValueOnce(chili);
    const res = await placeRecipe(jsonRequest(RECIPE_URL, "POST", { ...placement, date: "2026-12-10" }));
    expect(res.status).toBe(200);
    expect(data.meals.upsertDay).toHaveBeenCalledWith(
      "user@example.com",
      "2026-12-07",
      expect.objectContaining({ date: "2026-12-10", status: "planned", meals: [expect.objectContaining({ recipeId: CHILI_ID })] })
    );
  });
});
