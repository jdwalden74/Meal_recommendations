import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserPreferences } from "@/lib/interfaces";

// The ML service and MongoDB are both mocked: `fetch` is stubbed and the data layer replaced.

const ratings = vi.hoisted(() => ({ getRecentRatings: vi.fn() }));

vi.mock("@/lib/datalayer", () => ({
  MealRatingData: function MealRatingData() {
    return ratings;
  },
}));

const ML_URL = "http://ml.test";
const USER = "user@example.com";

const preferences: UserPreferences = {
  userId: USER,
  dietaryRestrictions: ["vegetarian"],
  allergies: ["peanuts"],
  dislikedIngredients: [],
  cuisinePreferences: [],
  caloricTarget: 2000,
  updatedAt: new Date("2026-12-01"),
};

const foods = [
  { name: "Lentils", category: "Legumes", calories: 116, protein_g: 9, carbs_g: 20, fat_g: 0.4, fiber_g: 8 },
];

const fetchMock = vi.fn();
let getRecommendations: typeof import("@/lib/ml").getRecommendations;
let ML_TIMEOUT_MS: number;

function okResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200 });
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ML_SERVICE_URL", ML_URL);
  ratings.getRecentRatings.mockResolvedValue([]);
  // A fresh module per test, so the results cache starts empty.
  vi.resetModules();
  ({ getRecommendations, ML_TIMEOUT_MS } = await import("@/lib/ml"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("getRecommendations: success", () => {
  it("posts the user's preferences and recent ratings and returns the service's foods", async () => {
    ratings.getRecentRatings.mockResolvedValueOnce([
      {
        mealName: "Dal",
        rating: 5,
        nutrition: { calories: 450, protein: 20, carbs: 60, fat: 12, fiber: 9 },
      },
    ]);
    fetchMock.mockResolvedValueOnce(okResponse(foods));

    const result = await getRecommendations(USER, preferences);

    expect(result).toEqual(foods);
    expect(ratings.getRecentRatings).toHaveBeenCalledWith(USER);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${ML_URL}/recommend`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      caloric_target: 2000,
      dietary_restrictions: ["vegetarian"],
      allergies: ["peanuts"],
      top_n: 15,
      rated_meals: [
        { name: "Dal", rating: 5, nutrition: { calories: 450, protein: 20, carbs: 60, fat: 12 } },
      ],
    });
  });

  it("serves a repeat call from the cache for 5 minutes, then asks the service again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    fetchMock.mockImplementation(async () => okResponse(foods));

    await getRecommendations(USER, preferences);
    vi.advanceTimersByTime(5 * 60 * 1000 - 1);
    await getRecommendations(USER, preferences);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await getRecommendations(USER, preferences);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("getRecommendations: failures return [] without throwing", () => {
  it("ML_SERVICE_URL not set → no request", async () => {
    vi.stubEnv("ML_SERVICE_URL", "");

    expect(await getRecommendations(USER, preferences)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const failures: [string, () => Promise<Response>][] = [
    ["service down", async () => Promise.reject(new TypeError("fetch failed"))],
    ["non-200 response", async () => new Response("boom", { status: 500 })],
    ["response that isn't JSON", async () => new Response("<html>", { status: 200 })],
  ];

  it.each(failures)("%s", async (_label, respond) => {
    fetchMock.mockImplementationOnce(respond);

    expect(await getRecommendations(USER, preferences)).toEqual([]);
  });

  it("ratings lookup fails → no request", async () => {
    ratings.getRecentRatings.mockRejectedValueOnce(new Error("db down"));

    expect(await getRecommendations(USER, preferences)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("service hangs → the request is aborted after ML_TIMEOUT_MS", async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    fetchMock.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );

    const pending = getRecommendations(USER, preferences);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    timeout.abort(new DOMException("timed out", "TimeoutError"));

    expect(await pending).toEqual([]);
    expect(timeoutSpy).toHaveBeenCalledWith(ML_TIMEOUT_MS);
  });

  it("a failure is not cached: the next call asks the service again", async () => {
    fetchMock.mockResolvedValueOnce(new Response("boom", { status: 503 }));
    fetchMock.mockResolvedValueOnce(okResponse(foods));

    expect(await getRecommendations(USER, preferences)).toEqual([]);
    expect(await getRecommendations(USER, preferences)).toEqual(foods);
  });
});
