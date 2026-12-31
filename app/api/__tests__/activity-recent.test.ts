import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { data, expectNoDataAccess, setSession, signInAs, signedOutSessions } from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET as recentActivity } from "@/app/api/activity/recent/route";

const USER = "user@example.com";
const TODAY = "2026-12-16";

const record = (date: string, source: "apple_health" | "app", steps: number, activeCalories: number) => ({
  userId: USER,
  date,
  source,
  steps,
  activeCalories,
  workouts: [],
  receivedAt: new Date(0),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
  signInAs(USER);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/activity/recent", () => {
  it.each(signedOutSessions)("is 401 with %s", async (_label, session) => {
    setSession(session);
    expect((await recentActivity()).status).toBe(401);
    expectNoDataAccess();
  });

  it("reads the signed-in user's last 3 days", async () => {
    await recentActivity();
    expect(data.activity.getRange).toHaveBeenCalledWith(USER, "2026-12-14", TODAY);
  });

  it("returns the days with activity, sources merged, oldest first", async () => {
    data.activity.getRange.mockResolvedValueOnce([
      record("2026-12-16", "apple_health", 9000, 400),
      record("2026-12-16", "app", 0, 0),
      record("2026-12-15", "apple_health", 0, 0),
      record("2026-12-14", "apple_health", 5000, 200),
    ]);
    expect(await (await recentActivity()).json()).toEqual([
      { date: "2026-12-14", steps: 5000, activeCalories: 200, workouts: [] },
      { date: "2026-12-16", steps: 9000, activeCalories: 400, workouts: [] },
    ]);
  });
});
