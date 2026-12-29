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

import { GET, POST } from "@/app/api/ratings/route";

const URL = "/api/ratings";
const nutrition = { calories: 500, protein: 30, carbs: 40, fat: 20 };
const valid = { mealId: "m1", mealName: "Chili", rating: 4, nutrition };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

describe("ratings: no session → 401", () => {
  for (const [label, session] of signedOutSessions) {
    it(`GET with ${label}`, async () => {
      setSession(session);
      const res = await GET();
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });

    it(`POST with ${label}`, async () => {
      setSession(session);
      const res = await POST(jsonRequest(URL, "POST", valid));
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });
  }
});

describe("ratings: POST invalid body → 400", () => {
  const bodies: [string, unknown, string][] = [
    ["missing mealId", { ...valid, mealId: undefined }, "mealId must be a non-empty string."],
    ["blank mealId", { ...valid, mealId: "   " }, "mealId must be a non-empty string."],
    ["numeric mealName", { ...valid, mealName: 7 }, "mealName must be a non-empty string."],
    ["rating 0", { ...valid, rating: 0 }, "rating must be an integer between 1 and 5."],
    ["rating 6", { ...valid, rating: 6 }, "rating must be an integer between 1 and 5."],
    ["rating 3.5", { ...valid, rating: 3.5 }, "rating must be an integer between 1 and 5."],
    ["rating as string", { ...valid, rating: "4" }, "rating must be an integer between 1 and 5."],
    ["unknown mealType", { ...valid, mealType: "brunch" }, "mealType must be one of breakfast, lunch, dinner, snack if provided."],
    ["mealType null", { ...valid, mealType: null }, "mealType must be one of breakfast, lunch, dinner, snack if provided."],
    ["missing nutrition", { ...valid, nutrition: undefined }, "nutrition must be an object."],
    [
      "negative calories",
      { ...valid, nutrition: { ...nutrition, calories: -1 } },
      "nutrition.calories must be a non-negative number.",
    ],
    [
      "string protein",
      { ...valid, nutrition: { ...nutrition, protein: "30" } },
      "nutrition.protein must be a non-negative number.",
    ],
    [
      "missing carbs",
      { ...valid, nutrition: { ...nutrition, carbs: undefined } },
      "nutrition.carbs must be a non-negative number.",
    ],
    [
      "negative fat",
      { ...valid, nutrition: { ...nutrition, fat: -5 } },
      "nutrition.fat must be a non-negative number.",
    ],
  ];

  for (const [label, body, message] of bodies) {
    it(label, async () => {
      const res = await POST(jsonRequest(URL, "POST", body));
      expect(res.status).toBe(400);
      expect((await res.json()).errors).toContain(message);
      expectNoDataAccess();
    });
  }

  it("collects several errors at once", async () => {
    const res = await POST(jsonRequest(URL, "POST", {}));
    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveLength(4);
    expectNoDataAccess();
  });

  for (const [label, text] of [
    ["malformed JSON", "{oops"],
    ["JSON null", "null"],
    ["JSON array", "[]"],
  ]) {
    it(label, async () => {
      const res = await POST(rawRequest(URL, "POST", text));
      expect(res.status).toBe(400);
      expectNoDataAccess();
    });
  }
});

describe("ratings: valid requests reach the data layer", () => {
  it("GET reads the signed-in user's ratings", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(data.ratings.getRecentRatings).toHaveBeenCalledWith("user@example.com");
  });

  it("POST stores only known fields, trimmed, for the signed-in user", async () => {
    const res = await POST(
      jsonRequest(URL, "POST", {
        ...valid,
        mealId: " m1 ",
        mealName: " Chili ",
        userId: "someone-else@example.com",
        nutrition: { ...nutrition, fiber: 8, extra: "x" },
      })
    );
    expect(res.status).toBe(200);
    expect(data.ratings.addRating).toHaveBeenCalledTimes(1);
    const saved = data.ratings.addRating.mock.calls[0][0 as never] as Record<string, unknown>;
    expect(saved).toEqual({
      userId: "user@example.com",
      mealId: "m1",
      mealName: "Chili",
      rating: 4,
      nutrition: { ...nutrition, fiber: 8 },
      ratedAt: expect.any(Date),
    });
  });

  it("POST keeps the meal's type when given", async () => {
    await POST(jsonRequest(URL, "POST", { ...valid, mealType: "dinner" }));
    expect(data.ratings.addRating).toHaveBeenCalledWith(expect.objectContaining({ mealType: "dinner" }));
  });
});
