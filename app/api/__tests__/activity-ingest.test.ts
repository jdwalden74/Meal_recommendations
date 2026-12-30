import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { data, expectNoDataAccess, unparseableBodies } from "./routeTestUtils";
import { hashIngestToken } from "@/lib/activity/ingestToken";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { POST as ingest } from "@/app/api/activity/ingest/route";

const OWNER = "user@example.com";
const TOKEN = "valid-token";
const URL = "http://localhost/api/activity/ingest";

const workout = { type: "running", start: "2026-12-29T07:00:00.000Z", durationMinutes: 30, calories: 280 };
const day = (date = "2026-12-29", changes: Record<string, unknown> = {}) => ({
  date,
  steps: 8412,
  activeCalories: 520,
  workouts: [workout],
  ...changes,
});

function send(body: unknown, authorization: string | null = `Bearer ${TOKEN}`, raw?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (authorization !== null) headers.authorization = authorization;
  return ingest(new NextRequest(URL, { method: "POST", headers, body: raw ?? JSON.stringify(body) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  data.ingestTokens.findByHash.mockResolvedValue({ userId: OWNER, name: "iPhone", tokenHash: hashIngestToken(TOKEN) });
});

describe("POST /api/activity/ingest: 401 without a valid ingest token", () => {
  it.each([
    ["no Authorization header", null],
    ["a non-Bearer scheme", `Basic ${TOKEN}`],
    ["an empty Bearer token", "Bearer "],
  ])("401 for %s, without looking anything up", async (_label, authorization) => {
    expect((await send({ days: [day()] }, authorization)).status).toBe(401);
    expectNoDataAccess();
  });

  it.each([
    ["an unknown token", "Bearer someone-elses-guess"],
    ["a revoked token (its hash is gone)", "Bearer revoked-token"],
  ])("401 for %s, without saving anything", async (_label, authorization) => {
    data.ingestTokens.findByHash.mockResolvedValueOnce(null);
    expect((await send({ days: [day()] }, authorization)).status).toBe(401);
    expect(data.ingestTokens.findByHash).toHaveBeenCalledWith(hashIngestToken(authorization.slice("Bearer ".length)));
    expect(data.activity.upsertDay).not.toHaveBeenCalled();
  });
});

describe("POST /api/activity/ingest: 400 for bad bodies, saving nothing", () => {
  const dayError =
    "each of days must be { date YYYY-MM-DD, steps 0–200000, activeCalories 0–20000, workouts: at most 20 of " +
    "{ type, start ISO time, durationMinutes 0–1440, calories? 0–10000 } }";
  const countError = "days must be an array of 1–14 items";
  const withWorkout = (changes: Record<string, unknown>) => ({ days: [day("2026-12-29", { workouts: [{ ...workout, ...changes }] })] });
  const bodies: [string, unknown, string][] = [
    ["missing days", {}, countError],
    ["days not an array", { days: day() }, countError],
    ["no days", { days: [] }, countError],
    ["15 days", { days: Array.from({ length: 15 }, (_, i) => day(`2026-12-${String(i + 1).padStart(2, "0")}`)) }, countError],
    ["the same date twice", { days: [day(), day()] }, "each date may appear only once in days"],
    ["an impossible date", { days: [day("2026-02-30")] }, dayError],
    ["a date-time instead of a date", { days: [day("2026-12-29T00:00:00Z")] }, dayError],
    ["negative steps", { days: [day("2026-12-29", { steps: -1 })] }, dayError],
    ["steps as text", { days: [day("2026-12-29", { steps: "8412" })] }, dayError],
    ["absurd steps", { days: [day("2026-12-29", { steps: 200_001 })] }, dayError],
    ["null calories", { days: [day("2026-12-29", { activeCalories: null })] }, dayError],
    ["absurd calories", { days: [day("2026-12-29", { activeCalories: 20_001 })] }, dayError],
    ["missing workouts", { days: [{ date: "2026-12-29", steps: 1, activeCalories: 1 }] }, dayError],
    ["21 workouts", { days: [day("2026-12-29", { workouts: Array(21).fill(workout) })] }, dayError],
    ["an unknown day field", { days: [day("2026-12-29", { userId: "someone@else.com" })] }, dayError],
    ["a blank workout type", withWorkout({ type: " " }), dayError],
    ["a bad workout start", withWorkout({ start: "yesterday" }), dayError],
    ["a workout longer than a day", withWorkout({ durationMinutes: 1441 }), dayError],
    ["negative workout calories", withWorkout({ calories: -5 }), dayError],
    ["an unknown workout field", withWorkout({ heartRate: 150 }), dayError],
  ];

  it.each(bodies)("400 for %s", async (_label, body, error) => {
    const res = await send(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(data.activity.upsertDay).not.toHaveBeenCalled();
  });

  it.each([
    ["infinite steps", `{"days":[{"date":"2026-12-29","steps":1e999,"activeCalories":0,"workouts":[]}]}`],
    ["infinite calories", `{"days":[{"date":"2026-12-29","steps":0,"activeCalories":1e999,"workouts":[]}]}`],
  ])("400 for %s (1e999 parses to Infinity)", async (_label, raw) => {
    const res = await send(undefined, `Bearer ${TOKEN}`, raw);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: dayError });
    expect(data.activity.upsertDay).not.toHaveBeenCalled();
  });

  it.each(unparseableBodies)("400 for %s", async (_label, raw, error) => {
    const res = await send(undefined, `Bearer ${TOKEN}`, raw);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(data.activity.upsertDay).not.toHaveBeenCalled();
  });
});

describe("POST /api/activity/ingest: saving", () => {
  const days = [day("2026-12-28", { workouts: [] }), day("2026-12-29")];
  const expectedUpserts = [
    [OWNER, "2026-12-28", "apple_health", { steps: 8412, activeCalories: 520, workouts: [] }],
    [OWNER, "2026-12-29", "apple_health", { steps: 8412, activeCalories: 520, workouts: [{ ...workout, start: new Date(workout.start) }] }],
  ];

  it("upserts each day as the token owner's Apple Health record, with workout starts as Dates", async () => {
    const res = await send({ days, userId: "someone@else.com" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ saved: 2 });
    expect(data.ingestTokens.findByHash).toHaveBeenCalledWith(hashIngestToken(TOKEN));
    expect(data.activity.upsertDay.mock.calls).toEqual(expectedUpserts);
  });

  it("re-sending the same days overwrites the same records", async () => {
    await send({ days });
    await send({ days });
    expect(data.activity.upsertDay.mock.calls).toEqual([...expectedUpserts, ...expectedUpserts]);
  });

  it("accepts the full 14 days", async () => {
    const fortnight = Array.from({ length: 14 }, (_, i) => day(`2026-12-${String(i + 1).padStart(2, "0")}`));
    expect(await (await send({ days: fortnight })).json()).toEqual({ saved: 14 });
  });

  it("accepts the Bearer scheme in any case", async () => {
    expect((await send({ days: [day()] }, `bearer ${TOKEN}`)).status).toBe(200);
  });

  it("allows workout calories to be left out", async () => {
    const noCalories = { type: "strength", start: "2026-12-29T18:00:00.000Z", durationMinutes: 50 };
    expect((await send({ days: [day("2026-12-29", { workouts: [noCalories] })] })).status).toBe(200);
  });
});
