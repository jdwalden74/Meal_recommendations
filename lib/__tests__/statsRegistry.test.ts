import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Stat, StatsContext, StatsDataSource } from "@/lib/stats/types";

type Registry = typeof import("@/lib/stats/registry");

const CTX: StatsContext = { userId: "user@example.com", range: { from: "2026-01-01", to: "2026-12-31" } };

/** A source whose single stat counts the records it loaded. */
function countingSource(id: string, records: number[] = [1, 2]): StatsDataSource<number> {
  return {
    id,
    label: id,
    load: vi.fn(async () => records),
    compute: vi.fn((loaded: number[]): Stat[] => [
      { id: `${id}.count`, sourceId: id, title: "Count", value: { kind: "number", value: loaded.length }, sampleSize: loaded.length },
    ]),
  };
}

const statIds = (stats: Stat[]) => stats.map((stat) => stat.id);

let registry: Registry;

beforeEach(async () => {
  vi.resetModules(); // a fresh, empty registry for each test
  registry = await import("@/lib/stats/registry");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("computeStats", () => {
  it("with no sources registered, has no stats", async () => {
    expect(await registry.computeStats(CTX)).toEqual([]);
  });

  it("loads each registered source for the context and computes its stats, in registration order", async () => {
    const meals = countingSource("meals", [1, 2, 3]);
    registry.registerSource(meals);
    registry.registerSource(countingSource("ratings"));

    const stats = await registry.computeStats(CTX);

    expect(statIds(stats)).toEqual(["meals.count", "ratings.count"]);
    expect(stats[0].value).toEqual({ kind: "number", value: 3 });
    expect(meals.load).toHaveBeenCalledWith(CTX);
    expect(meals.compute).toHaveBeenCalledWith([1, 2, 3], CTX);
  });

  it("with `only`, loads and computes just the sources named", async () => {
    const meals = countingSource("meals");
    registry.registerSource(meals);
    registry.registerSource(countingSource("ratings"));

    expect(statIds(await registry.computeStats(CTX, ["ratings", "unknown"]))).toEqual(["ratings.count"]);
    expect(meals.load).not.toHaveBeenCalled();
  });

  it.each([
    ["loading", { load: async () => Promise.reject(new Error("db down")) }],
    ["computing", { compute: () => { throw new Error("bad record"); } }],
  ])("leaves out a source that fails while %s, logs it, and keeps the others", async (_, failure) => {
    registry.registerSource({ ...countingSource("meals"), ...failure });
    registry.registerSource(countingSource("ratings"));

    expect(statIds(await registry.computeStats(CTX))).toEqual(["ratings.count"]);
    expect(console.error).toHaveBeenCalledWith('[stats] source "meals" failed', expect.any(Error));
  });
});

describe("registerSource", () => {
  it("rejects a second source with the same id, keeping the first", async () => {
    registry.registerSource(countingSource("meals", [1]));

    expect(() => registry.registerSource(countingSource("meals", [1, 2]))).toThrow('Stats source "meals" is already registered');
    expect(await registry.computeStats(CTX)).toEqual([expect.objectContaining({ id: "meals.count", sampleSize: 1 })]);
  });
});
