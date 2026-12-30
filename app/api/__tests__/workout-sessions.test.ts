import { NextRequest } from "next/server";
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
  unparseableBodies,
} from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET as listSessions, POST as startSession } from "@/app/api/workouts/sessions/route";
import { PUT as saveExercises } from "@/app/api/workouts/sessions/[id]/route";
import { POST as finishSession } from "@/app/api/workouts/sessions/[id]/finish/route";

const USER = "user@example.com";
const ID = "64b7f0c2a1b2c3d4e5f60718";
const TEMPLATE_ID = "64b7f0c2a1b2c3d4e5f60799";
const URL = "/api/workouts/sessions";
const ID_URL = `${URL}/${ID}`;
const DATE = "2026-12-25";

const set = { weightKg: 61.235, enteredUnit: "lb", enteredWeight: 135, reps: 8, rpe: 8.5, completed: true };
const bench = { exerciseSlug: "barbell_bench_press", exerciseName: "Barbell Bench Press", sets: [set] };
const pushDay = {
  name: "Push day",
  exercises: [
    { exerciseSlug: "barbell_bench_press", targetSets: 2, targetReps: "8-12", restSeconds: 90 },
    { exerciseSlug: "my_dips", targetSets: 1 },
  ],
};

const asNext = (request: Request) => new NextRequest(request);
const idParams = (id = ID) => ({ params: Promise.resolve({ id }) });
const start = (body: unknown) => startSession(asNext(jsonRequest(URL, "POST", body)));
const save = (body: unknown, id = ID) => saveExercises(asNext(jsonRequest(ID_URL, "PUT", body)), idParams(id));
const finish = (id = ID) => finishSession(asNext(jsonRequest(`${ID_URL}/finish`, "POST", {})), idParams(id));
const list = (query: string) => listSessions(asNext(getRequest(`${URL}${query}`)));

beforeEach(() => {
  vi.clearAllMocks();
  signInAs(USER);
});

describe("workout sessions: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET list", () => list(`?from=${DATE}&to=${DATE}`)],
    ["POST start", () => start({ date: DATE })],
    ["PUT exercises", () => save({ exercises: [bench] })],
    ["POST finish", () => finish()],
  ];

  for (const [sessionLabel, session] of signedOutSessions) {
    it.each(calls)(`%s with ${sessionLabel}`, async (_label, call) => {
      setSession(session);
      const res = await call();
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });
  }
});

describe("GET /api/workouts/sessions (list by range)", () => {
  it("lists the user's sessions in the range", async () => {
    data.sessions.getSessionsInRange.mockResolvedValueOnce([bench] as never);
    const res = await list("?from=2026-12-01&to=2026-12-31");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([bench]);
    expect(data.sessions.getSessionsInRange).toHaveBeenCalledWith(USER, "2026-12-01", "2026-12-31");
  });

  it.each([
    ["no dates", ""],
    ["missing to", "?from=2026-12-01"],
    ["impossible date", "?from=2026-02-30&to=2026-03-01"],
    ["from after to", "?from=2026-12-31&to=2026-12-01"],
  ])("400 for %s", async (_label, query) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expectNoDataAccess();
  });
});

describe("POST /api/workouts/sessions (start)", () => {
  it("starts a quick workout with no template", async () => {
    const res = await start({ date: DATE, name: "ignored", userId: "other@example.com" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ insertedId: "session-1" });
    expect(data.sessions.startSession).toHaveBeenCalledWith(USER, { name: "Workout", date: DATE, exercises: [] });
  });

  it("starts from the user's template with names snapshotted, sets prefilled from last time and rest copied", async () => {
    data.templates.getTemplate.mockResolvedValueOnce(pushDay);
    data.exercises.getExercisesBySlugs.mockResolvedValueOnce([{ slug: "barbell_bench_press", name: "Barbell Bench Press" }]);
    data.sessions.getLastFinishedWith.mockResolvedValueOnce({ exercises: [bench] }); // bench; none for dips
    const res = await start({ date: DATE, templateId: TEMPLATE_ID });

    expect(res.status).toBe(201);
    expect(data.templates.getTemplate).toHaveBeenCalledWith(USER, TEMPLATE_ID);
    expect(data.exercises.getExercisesBySlugs).toHaveBeenCalledWith(USER, ["barbell_bench_press", "my_dips"]);
    expect(data.sessions.getLastFinishedWith).toHaveBeenCalledWith(USER, "barbell_bench_press");
    expect(data.sessions.getLastFinishedWith).toHaveBeenCalledWith(USER, "my_dips");
    const lastBench = { weightKg: 61.235, enteredUnit: "lb", enteredWeight: 135, reps: 8, completed: false };
    expect(data.sessions.startSession).toHaveBeenCalledWith(USER, {
      templateId: TEMPLATE_ID,
      name: "Push day",
      date: DATE,
      exercises: [
        {
          exerciseSlug: "barbell_bench_press",
          exerciseName: "Barbell Bench Press",
          sets: [lastBench, { reps: 8, completed: false }],
          restSeconds: 90,
        },
        { exerciseSlug: "my_dips", exerciseName: "my_dips", sets: [{ completed: false }] },
      ],
    });
  });

  it("409 with the active session's id while another session is unfinished", async () => {
    data.sessions.getActiveSession.mockResolvedValueOnce({ _id: ID });
    const res = await start({ date: DATE });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Finish your current workout first.", sessionId: ID });
    expect(data.sessions.getActiveSession).toHaveBeenCalledWith(USER);
    expect(data.sessions.startSession).not.toHaveBeenCalled();
  });

  it("404 when the template isn't the user's", async () => {
    const res = await start({ date: DATE, templateId: TEMPLATE_ID });
    expect(res.status).toBe(404);
    expect(data.sessions.startSession).not.toHaveBeenCalled();
  });

  it.each([
    ["missing date", {}, "date must be a valid ISO date (YYYY-MM-DD)"],
    ["impossible date", { date: "2026-13-01" }, "date must be a valid ISO date (YYYY-MM-DD)"],
    ["malformed templateId", { date: DATE, templateId: "abc" }, "templateId must be a template id"],
  ])("400 for %s", async (_label, body, error) => {
    const res = await start(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });
});

describe("PUT /api/workouts/sessions/[id] (save sets)", () => {
  const withSet = (changes: Record<string, unknown>) => ({ exercises: [{ ...bench, sets: [{ ...set, ...changes }] }] });
  const withExercise = (changes: Record<string, unknown>) => ({ exercises: [{ ...bench, ...changes }] });
  const LIST_ERROR = "exercises must be an array of 0–30 items";
  const ITEM_ERROR =
    "each of exercises must be { exerciseSlug, exerciseName, sets: at most 30 of { completed, weightKg? ≥ 0, " +
    "enteredUnit? kg|lb, enteredWeight? ≥ 0, reps? whole 0–100, durationSeconds? whole 0–3600, " +
    "rpe? 6–10 in 0.5 steps, isWarmup?, completedAt? ISO time, notes? }, restSeconds? whole 0–600, notes? }";

  it("saves the exercises for the user's session, with completedAt stored as a Date", async () => {
    data.sessions.replaceExercises.mockResolvedValueOnce({ _id: ID, exercises: [bench] });
    const completedAt = "2026-12-25T18:30:00.000Z";
    const res = await save(withSet({ completedAt }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ _id: ID, exercises: [bench] });
    expect(data.sessions.replaceExercises).toHaveBeenCalledWith(USER, ID, [
      { ...bench, sets: [{ ...set, completedAt: new Date(completedAt) }] },
    ]);
  });

  it.each([
    ["weight, reps and RPE at their lower limits", { weightKg: 0, reps: 0, rpe: 6 }],
    ["reps and RPE at their upper limits", { reps: 100, rpe: 10 }],
    ["a bodyweight set", { weightKg: undefined, enteredUnit: undefined, enteredWeight: undefined }],
    ["a timed warm-up", { durationSeconds: 3600, isWarmup: true, notes: "easy" }],
  ])("accepts %s", async (_label, changes) => {
    data.sessions.replaceExercises.mockResolvedValueOnce({ _id: ID });
    expect((await save(withSet(changes))).status).toBe(200);
  });

  it.each([0, 600])("accepts a rest of %i seconds", async (restSeconds) => {
    data.sessions.replaceExercises.mockResolvedValueOnce({ _id: ID });
    expect((await save(withExercise({ restSeconds }))).status).toBe(200);
  });

  it("accepts an exercise with no sets yet and a session with no exercises", async () => {
    data.sessions.replaceExercises.mockResolvedValueOnce({ _id: ID }).mockResolvedValueOnce({ _id: ID });
    expect((await save(withExercise({ sets: [] }))).status).toBe(200);
    expect((await save({ exercises: [] })).status).toBe(200);
  });

  it.each([
    ["missing exercises", {}, LIST_ERROR],
    ["exercises not an array", { exercises: bench }, LIST_ERROR],
    ["31 exercises", { exercises: Array(31).fill(bench) }, LIST_ERROR],
    ["blank exerciseName", withExercise({ exerciseName: " " }), ITEM_ERROR],
    ["missing exerciseSlug", withExercise({ exerciseSlug: undefined }), ITEM_ERROR],
    ["31 sets", withExercise({ sets: Array(31).fill(set) }), ITEM_ERROR],
    ["unknown exercise field", withExercise({ userId: "other@example.com" }), ITEM_ERROR],
    ["negative weight", withSet({ weightKg: -1 }), ITEM_ERROR],
    ["weight null", withSet({ weightKg: null }), ITEM_ERROR],
    ["unit stones", withSet({ enteredUnit: "st" }), ITEM_ERROR],
    ["reps 101", withSet({ reps: 101 }), ITEM_ERROR],
    ["reps -1", withSet({ reps: -1 }), ITEM_ERROR],
    ["reps 8.5", withSet({ reps: 8.5 }), ITEM_ERROR],
    ["RPE 5.5", withSet({ rpe: 5.5 }), ITEM_ERROR],
    ["RPE 10.5", withSet({ rpe: 10.5 }), ITEM_ERROR],
    ["RPE 8.3", withSet({ rpe: 8.3 }), ITEM_ERROR],
    ["duration over an hour", withSet({ durationSeconds: 3601 }), ITEM_ERROR],
    ["completed missing", withSet({ completed: undefined }), ITEM_ERROR],
    ["completed a string", withSet({ completed: "yes" }), ITEM_ERROR],
    ["isWarmup a string", withSet({ isWarmup: "no" }), ITEM_ERROR],
    ["completedAt not a date", withSet({ completedAt: "yesterday" }), ITEM_ERROR],
    ["unknown set field", withSet({ estimated1rm: 80 }), ITEM_ERROR],
    ["set null", withExercise({ sets: [null] }), ITEM_ERROR],
    ["set notes too long", withSet({ notes: "x".repeat(5001) }), ITEM_ERROR],
    ["exercise notes too long", withExercise({ notes: "x".repeat(5001) }), ITEM_ERROR],
    ["exerciseName too long", withExercise({ exerciseName: "x".repeat(201) }), ITEM_ERROR],
    ["exerciseSlug too long", withExercise({ exerciseSlug: "x".repeat(201) }), ITEM_ERROR],
    ["rest over 10 minutes", withExercise({ restSeconds: 601 }), ITEM_ERROR],
    ["rest 1.5 seconds", withExercise({ restSeconds: 1.5 }), ITEM_ERROR],
  ])("400 for %s", async (_label, body, error) => {
    // JSON drops undefined fields, as a real client's request would.
    const res = await save(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it.each(["weightKg", "enteredWeight"])("400 for an infinite %s (a JSON number too large for a double)", async (field) => {
    const text = JSON.stringify({ exercises: [bench] }).replace('"completed":true', `"completed":true,"${field}":1e999`);
    const res = await saveExercises(asNext(rawRequest(ID_URL, "PUT", text)), idParams());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: ITEM_ERROR });
    expectNoDataAccess();
  });

  it.each(unparseableBodies)("400 for %s", async (_label, text, error) => {
    const res = await saveExercises(asNext(rawRequest(ID_URL, "PUT", text)), idParams());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it("404 when the session isn't the user's", async () => {
    expect((await save({ exercises: [bench] })).status).toBe(404);
  });

  it("404 for a malformed id, without querying", async () => {
    expect((await save({ exercises: [bench] }, "abc")).status).toBe(404);
    expectNoDataAccess();
  });
});

describe("POST /api/workouts/sessions/[id]/finish", () => {
  it("finishes the user's session and returns it", async () => {
    data.sessions.finishSession.mockResolvedValueOnce({ _id: ID, finishedAt: "2026-12-25T19:00:00.000Z" });
    const res = await finish();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ _id: ID, finishedAt: "2026-12-25T19:00:00.000Z" });
    expect(data.sessions.finishSession).toHaveBeenCalledWith(USER, ID);
  });

  it("404 when the session isn't the user's or is already finished", async () => {
    expect((await finish()).status).toBe(404);
    expect(data.activity.upsertDay).not.toHaveBeenCalled();
  });

  it("404 for a malformed id, without querying", async () => {
    expect((await finish("abc")).status).toBe(404);
    expectNoDataAccess();
  });

  describe("records the day's finished sessions as the user's in-app activity", () => {
    const at = (time: string) => new Date(`${DATE}T${time}Z`);
    const finished = { _id: ID, date: DATE, startedAt: at("18:00:00"), finishedAt: at("18:45:00") };
    const earlier = { _id: TEMPLATE_ID, date: DATE, startedAt: at("07:00:00"), finishedAt: at("07:30:00") };

    it("upserts that day's app record with one strength workout per finished session", async () => {
      data.sessions.finishSession.mockResolvedValueOnce(finished);
      data.sessions.getSessionsInRange.mockResolvedValueOnce([finished, earlier]);
      expect((await finish()).status).toBe(200);
      expect(data.sessions.getSessionsInRange).toHaveBeenCalledWith(USER, DATE, DATE);
      expect(data.activity.upsertDay).toHaveBeenCalledWith(USER, DATE, "app", {
        steps: 0,
        activeCalories: 0,
        workouts: [
          { type: "strength", start: earlier.startedAt, durationMinutes: 30 },
          { type: "strength", start: finished.startedAt, durationMinutes: 45 },
        ],
      });
    });

    it("still returns the finished session when the activity write fails", async () => {
      vi.spyOn(console, "error").mockImplementationOnce(() => {});
      data.sessions.finishSession.mockResolvedValueOnce(finished);
      data.activity.upsertDay.mockRejectedValueOnce(new Error("db down"));
      const res = await finish();
      expect(res.status).toBe(200);
      expect((await res.json())._id).toBe(ID);
    });
  });
});
