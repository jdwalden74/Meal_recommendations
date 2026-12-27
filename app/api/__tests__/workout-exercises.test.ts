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

import { GET as searchExercises, POST as createExercise } from "@/app/api/workouts/exercises/route";
import { DELETE as archiveExercise } from "@/app/api/workouts/exercises/[slug]/route";
import { GET as getLastSets } from "@/app/api/workouts/exercises/[slug]/last/route";

const USER = "user@example.com";
const URL = "/api/workouts/exercises";
const SLUG = "user-64b7f0c2a1b2c3d4e5f60718";

const valid = { name: "Cable Curl", kind: "weight_reps", primaryMuscles: ["biceps"] };

const asNext = (request: Request) => new NextRequest(request);
const search = (query = "") => searchExercises(asNext(getRequest(`${URL}${query}`)));
const post = (body: unknown) => createExercise(asNext(jsonRequest(URL, "POST", body)));
const archive = (slug = SLUG) =>
  archiveExercise(asNext(getRequest(`${URL}/${slug}`)), { params: Promise.resolve({ slug }) });
const lastSets = (slug = "bench") =>
  getLastSets(asNext(getRequest(`${URL}/${slug}/last`)), { params: Promise.resolve({ slug }) });

beforeEach(() => {
  vi.clearAllMocks();
  signInAs(USER);
});

describe("exercise library: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET search", () => search()],
    ["POST", () => post(valid)],
    ["DELETE (archive)", () => archive()],
    ["GET last sets", () => lastSets()],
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

describe("exercise library: GET search", () => {
  it.each([
    ["no filters", "", { q: undefined, muscle: undefined, equipment: undefined }],
    ["empty filters", "?q=&muscle=&equipment=", { q: undefined, muscle: undefined, equipment: undefined }],
    ["all three filters", "?q=curl&muscle=biceps&equipment=cable", { q: "curl", muscle: "biceps", equipment: "cable" }],
  ])("%s reach the data layer for the signed-in user", async (_label, query, filters) => {
    data.exercises.searchExercises.mockResolvedValueOnce([valid]);
    const res = await search(query);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([valid]);
    expect(data.exercises.searchExercises).toHaveBeenCalledWith(USER, filters);
  });

  it.each([
    ["an unknown muscle", "?muscle=lats", "muscle must be one of chest, back, shoulders, biceps, triceps, forearms, quads, hamstrings, glutes, calves, abs, other"],
    ["q over 200 characters", `?q=${"x".repeat(201)}`, "q must be at most 200 characters"],
    ["equipment over 50 characters", `?equipment=${"x".repeat(51)}`, "equipment must be at most 50 characters"],
  ])("%s → 400", async (_label, query, error) => {
    const res = await search(query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it("accepts the length limits", async () => {
    expect((await search(`?q=${"x".repeat(200)}&equipment=${"x".repeat(50)}`)).status).toBe(200);
  });
});

describe("exercise library: POST your own exercise", () => {
  const muscleList = (field: string, min: number) => `${field} must be an array of ${min}–12 items`;
  const muscleItem = (field: string) => `each of ${field} must be a muscle group`;
  const bodies: [string, unknown, string][] = [
    ["missing name", { ...valid, name: undefined }, "name is required"],
    ["blank name", { ...valid, name: " " }, "name is required"],
    ["name too long", { ...valid, name: "x".repeat(201) }, "name must be at most 200 characters"],
    ["missing kind", { ...valid, kind: undefined }, "kind must be one of weight_reps, bodyweight_reps, duration"],
    ["unknown kind", { ...valid, kind: "cardio" }, "kind must be one of weight_reps, bodyweight_reps, duration"],
    ["missing primaryMuscles", { ...valid, primaryMuscles: undefined }, muscleList("primaryMuscles", 1)],
    ["no primaryMuscles", { ...valid, primaryMuscles: [] }, muscleList("primaryMuscles", 1)],
    ["13 primaryMuscles", { ...valid, primaryMuscles: Array(13).fill("biceps") }, muscleList("primaryMuscles", 1)],
    ["an unknown primary muscle", { ...valid, primaryMuscles: ["lats"] }, muscleItem("primaryMuscles")],
    ["secondaryMuscles not an array", { ...valid, secondaryMuscles: "forearms" }, muscleList("secondaryMuscles", 0)],
    ["an unknown secondary muscle", { ...valid, secondaryMuscles: ["neck"] }, muscleItem("secondaryMuscles")],
    ["equipment not text", { ...valid, equipment: 3 }, "equipment must be text of at most 50 characters"],
    ["equipment too long", { ...valid, equipment: "x".repeat(51) }, "equipment must be text of at most 50 characters"],
  ];

  it.each(bodies)("%s → 400", async (_label, body, error) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it.each(unparseableBodies)("%s → 400", async (_label, text, error) => {
    const res = await createExercise(asNext(rawRequest(URL, "POST", text)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it("saves only the known fields (name trimmed, no secondary muscles = none) and returns the new exercise", async () => {
    const res = await post({ ...valid, name: " Cable Curl ", userId: "other@example.com", slug: "Barbell_Squat", archived: true });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ...valid, secondaryMuscles: [], slug: "user-1", source: "user", userId: USER });
    expect(data.exercises.createExercise).toHaveBeenCalledWith(USER, { ...valid, secondaryMuscles: [] });
  });

  it("stores each muscle once, so weekly set counts don't count it twice", async () => {
    expect((await post({ ...valid, primaryMuscles: ["biceps", "biceps"], secondaryMuscles: ["forearms", "forearms"] })).status).toBe(201);
    expect(data.exercises.createExercise).toHaveBeenCalledWith(USER, { ...valid, secondaryMuscles: ["forearms"] });
  });

  it("keeps secondary muscles and equipment when given", async () => {
    const full = { ...valid, secondaryMuscles: ["forearms"], equipment: "cable" };
    expect((await post(full)).status).toBe(201);
    expect(data.exercises.createExercise).toHaveBeenCalledWith(USER, full);
  });
});

describe("exercise library: DELETE archives your own exercise", () => {
  it("archives the signed-in user's exercise", async () => {
    data.exercises.archiveExercise.mockResolvedValueOnce({ ...valid, slug: SLUG, archived: true });
    const res = await archive();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ archived: true });
    expect(data.exercises.archiveExercise).toHaveBeenCalledWith(USER, SLUG);
  });

  it("a seed exercise, another user's or an unknown slug (nothing matched) → 404", async () => {
    const res = await archive("Barbell_Squat");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });
});

describe("exercise library: GET last time's sets", () => {
  const done = { weightKg: 60, reps: 8, completed: true };

  it("returns the completed sets of the user's last finished session with the exercise", async () => {
    data.sessions.getLastFinishedWith.mockResolvedValueOnce({
      exercises: [{ exerciseSlug: "bench", exerciseName: "Bench", sets: [done, { ...done, completed: false }] }],
    });

    const res = await lastSets();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([done]);
    expect(data.sessions.getLastFinishedWith).toHaveBeenCalledWith(USER, "bench");
  });

  it("with no such session, returns no sets", async () => {
    const res = await lastSets("never-done");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });
});
