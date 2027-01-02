import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { data, expectNoDataAccess, getRequest, setSession, signInAs, signedOutSessions } from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);
const mocks = vi.hoisted(() => ({ computeStats: vi.fn() }));
vi.mock("@/lib/stats/registry", () => ({ computeStats: mocks.computeStats, registerSource: () => {} }));

import { GET } from "@/app/api/stats/route";

const USER = "user@example.com";
const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };
const PREVIOUS_31_DAYS = { from: "2026-10-31", to: "2026-11-30" }; // the 31 days before December
const stat = (id: string, value: number) => ({ id, sourceId: id.split(".")[0], title: id, value: { kind: "number", value }, sampleSize: 1 });

const getStats = (query: string) => GET(new NextRequest(getRequest(`/api/stats?${query}`)));

beforeEach(() => {
  vi.clearAllMocks();
  signInAs(USER);
  data.prefs.getPreferences.mockResolvedValue({ userId: USER, caloricTarget: 2000 } as never);
  mocks.computeStats.mockImplementation(async ({ range }) => [stat("meals.mealsEaten", range.from === DECEMBER.from ? 90 : 80)]);
});

describe("GET /api/stats", () => {
  it.each(signedOutSessions)("401 with %s, reading nothing", async (_label, session) => {
    setSession(session);

    const res = await getStats("from=2026-12-01&to=2026-12-31");

    expect(res.status).toBe(401);
    expectNoDataAccess();
    expect(mocks.computeStats).not.toHaveBeenCalled();
  });

  it.each([
    ["no dates", "", "from must be a date (YYYY-MM-DD)"],
    ["an impossible date", "from=2026-12-01&to=2026-12-32", "to must be a date (YYYY-MM-DD)"],
    ["over 366 days", "from=2025-01-01&to=2026-12-31", "the range can be at most 366 days"],
    ["an unknown source", "from=2026-12-01&to=2026-12-31&sources=meals,everyone", "sources must be from: meals, ratings, cookbook, workouts, activity"],
    ["another compare", "from=2026-12-01&to=2026-12-31&compare=everyone", "compare must be previous"],
  ])("400 for %s, reading nothing", async (_label, query, error) => {
    const res = await getStats(query);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
    expect(mocks.computeStats).not.toHaveBeenCalled();
  });

  it("returns the signed-in user's stats for the range, with their calorie target", async () => {
    const res = await getStats("from=2026-12-01&to=2026-12-31");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ range: DECEMBER, stats: [stat("meals.mealsEaten", 90)] });
    expect(data.prefs.getPreferences).toHaveBeenCalledWith(USER);
    expect(mocks.computeStats).toHaveBeenCalledExactlyOnceWith({ userId: USER, range: DECEMBER, caloricTarget: 2000 }, undefined);
  });

  it("computes only the asked-for sources", async () => {
    await getStats("from=2026-12-01&to=2026-12-31&sources=meals,ratings");
    expect(mocks.computeStats).toHaveBeenCalledWith(expect.anything(), ["meals", "ratings"]);
  });

  it("computes stats without a calorie target when the user has no preferences", async () => {
    data.prefs.getPreferences.mockResolvedValueOnce(null);
    await getStats("from=2026-12-01&to=2026-12-31");
    expect(mocks.computeStats).toHaveBeenCalledWith({ userId: USER, range: DECEMBER, caloricTarget: undefined }, undefined);
  });

  it("with compare=previous also returns the same stats for the period of the same length before", async () => {
    const res = await getStats("from=2026-12-01&to=2026-12-31&sources=meals&compare=previous");

    expect(await res.json()).toEqual({
      range: DECEMBER,
      stats: [stat("meals.mealsEaten", 90)],
      previous: { range: PREVIOUS_31_DAYS, stats: [stat("meals.mealsEaten", 80)] },
    });
    expect(mocks.computeStats).toHaveBeenCalledWith({ userId: USER, range: PREVIOUS_31_DAYS, caloricTarget: 2000 }, ["meals"]);
  });
});
