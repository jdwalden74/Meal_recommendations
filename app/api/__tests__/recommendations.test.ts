import { beforeEach, describe, expect, it, vi } from "vitest";
import { data, expectNoDataAccess, setSession, signInAs, signedOutSessions } from "./routeTestUtils";

const ml = vi.hoisted(() => ({ getRecommendations: vi.fn() }));

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);
vi.mock("@/lib/ml", () => ml);

import { GET } from "@/app/api/recommendations/route";

const preferences = { userId: "user@example.com", dietaryRestrictions: ["vegetarian"], caloricTarget: 2000 };
const foods = [{ name: "Lentils", category: "Legumes", calories: 116, protein_g: 9, carbs_g: 20, fat_g: 0.4, fiber_g: 8 }];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

describe("recommendations: no session → 401", () => {
  for (const [label, session] of signedOutSessions) {
    it(`GET with ${label}`, async () => {
      setSession(session);
      const res = await GET();
      expect(res.status).toBe(401);
      expectNoDataAccess();
      expect(ml.getRecommendations).not.toHaveBeenCalled();
    });
  }
});

describe("recommendations: signed in", () => {
  it("returns the ML results for the signed-in user's preferences", async () => {
    data.prefs.getPreferences.mockResolvedValueOnce(preferences as never);
    ml.getRecommendations.mockResolvedValueOnce(foods);

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(foods);
    expect(data.prefs.getPreferences).toHaveBeenCalledWith("user@example.com");
    expect(ml.getRecommendations).toHaveBeenCalledWith("user@example.com", preferences);
  });

  it("returns [] without calling the ML service when the user has no preferences", async () => {
    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(ml.getRecommendations).not.toHaveBeenCalled();
  });

  it("returns [] when loading recommendations throws", async () => {
    data.prefs.getPreferences.mockResolvedValueOnce(preferences as never);
    ml.getRecommendations.mockRejectedValueOnce(new Error("ML service down"));

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });
});
