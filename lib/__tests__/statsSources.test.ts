import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ registerSource: vi.fn() }));
vi.mock("@/lib/stats/registry", () => ({ registerSource: mocks.registerSource }));
vi.mock("@/lib/datalayer", () => ({}));

import { STATS_SOURCE_IDS } from "@/lib/stats/sources";

describe("stats sources", () => {
  it("registers every source once, meals first", () => {
    expect(STATS_SOURCE_IDS).toEqual(["meals", "ratings", "cookbook", "workouts", "activity"]);
    expect(mocks.registerSource.mock.calls.map(([source]) => source.id)).toEqual(STATS_SOURCE_IDS);
  });
});
