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

import { GET as listTemplates, POST as createTemplate } from "@/app/api/workouts/templates/route";
import {
  DELETE as deleteTemplate,
  GET as getTemplate,
  PUT as replaceTemplate,
} from "@/app/api/workouts/templates/[id]/route";

const USER = "user@example.com";
const ID = "64b7f0c2a1b2c3d4e5f60718";
const URL = "/api/workouts/templates";
const ID_URL = `${URL}/${ID}`;

const bench = { exerciseSlug: "barbell_bench_press", targetSets: 3, targetReps: "8-12", restSeconds: 120 };
const valid = { name: "Push day", exercises: [bench] };

const asNext = (request: Request) => new NextRequest(request);
const idParams = (id = ID) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) => createTemplate(asNext(jsonRequest(URL, "POST", body)));
const put = (body: unknown, id = ID) => replaceTemplate(asNext(jsonRequest(ID_URL, "PUT", body)), idParams(id));

beforeEach(() => {
  vi.clearAllMocks();
  signInAs(USER);
});

describe("workout templates: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET list", () => listTemplates()],
    ["POST", () => post(valid)],
    ["GET one", () => getTemplate(asNext(getRequest(ID_URL)), idParams())],
    ["PUT", () => put(valid)],
    ["DELETE", () => deleteTemplate(asNext(getRequest(ID_URL)), idParams())],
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

describe("workout templates: invalid body → 400 (POST and PUT)", () => {
  const exerciseError =
    "each of exercises must be { exerciseSlug, targetSets whole 1–20, targetReps? ≤ 50 chars, " +
    "restSeconds? whole 0–600, notes? ≤ 5000 chars }";
  const withExercise = (changes: Record<string, unknown>) => ({ ...valid, exercises: [{ ...bench, ...changes }] });
  const bodies: [string, unknown, string][] = [
    ["missing name", { exercises: [bench] }, "name is required"],
    ["blank name", { ...valid, name: "  " }, "name is required"],
    ["name too long", { ...valid, name: "x".repeat(201) }, "name must be at most 200 characters"],
    ["missing exercises", { name: "Push day" }, "exercises must be an array of at most 30 items"],
    ["exercises not an array", { ...valid, exercises: bench }, "exercises must be an array of at most 30 items"],
    ["31 exercises", { ...valid, exercises: Array(31).fill(bench) }, "exercises must be an array of at most 30 items"],
    ["blank exerciseSlug", withExercise({ exerciseSlug: " " }), exerciseError],
    ["targetSets 0", withExercise({ targetSets: 0 }), exerciseError],
    ["targetSets 21", withExercise({ targetSets: 21 }), exerciseError],
    ["targetSets 2.5", withExercise({ targetSets: 2.5 }), exerciseError],
    ["targetReps a number", withExercise({ targetReps: 10 }), exerciseError],
    ["restSeconds -1", withExercise({ restSeconds: -1 }), exerciseError],
    ["restSeconds 601", withExercise({ restSeconds: 601 }), exerciseError],
    ["notes too long", withExercise({ notes: "x".repeat(5001) }), exerciseError],
    ["unknown exercise field", withExercise({ userId: "other@example.com" }), exerciseError],
    ["exercise null", { ...valid, exercises: [null] }, exerciseError],
    ["targetReps too long", withExercise({ targetReps: "x".repeat(51) }), exerciseError],
  ];

  it.each(bodies)("POST: %s", async (_label, body, error) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it.each(bodies)("PUT: %s", async (_label, body, error) => {
    const res = await put(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it.each(unparseableBodies)("POST and PUT: %s", async (_label, text, error) => {
    for (const res of [
      await createTemplate(asNext(rawRequest(URL, "POST", text))),
      await replaceTemplate(asNext(rawRequest(ID_URL, "PUT", text)), idParams()),
    ]) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error });
    }
    expectNoDataAccess();
  });
});

describe("workout templates: valid requests reach the data layer for the signed-in user", () => {
  it("GET lists the user's templates", async () => {
    data.templates.getTemplates.mockResolvedValueOnce([valid] as never);
    const res = await listTemplates();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([valid]);
    expect(data.templates.getTemplates).toHaveBeenCalledWith(USER);
  });

  it("POST saves only name (trimmed) and exercises, and returns 201", async () => {
    const res = await post({ ...valid, name: " Push day ", userId: "other@example.com", createdAt: "2020-01-01" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ insertedId: "template-1" });
    expect(data.templates.createTemplate).toHaveBeenCalledWith(USER, valid);
  });

  it("POST accepts a template with no exercises yet and an exercise with only the required fields", async () => {
    expect((await post({ name: "Legs", exercises: [] })).status).toBe(201);
    expect((await post({ name: "Legs", exercises: [{ exerciseSlug: "squat", targetSets: 5 }] })).status).toBe(201);
  });

  it("POST accepts the upper limits (30 exercises, 20 sets, 600 s rest, 50-char reps)", async () => {
    const atLimits = { exerciseSlug: "squat", targetSets: 20, restSeconds: 600, targetReps: "x".repeat(50) };
    expect((await post({ name: "Legs", exercises: Array(30).fill(atLimits) })).status).toBe(201);
  });

  it("GET one returns the user's template", async () => {
    data.templates.getTemplate.mockResolvedValueOnce(valid);
    const res = await getTemplate(asNext(getRequest(ID_URL)), idParams());
    expect(res.status).toBe(200);
    expect(data.templates.getTemplate).toHaveBeenCalledWith(USER, ID);
  });

  it("PUT replaces only name (trimmed) and exercises and returns the updated template", async () => {
    data.templates.updateTemplate.mockResolvedValueOnce(valid);
    const res = await put({ ...valid, name: "Push day ", userId: "other@example.com" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(valid);
    expect(data.templates.updateTemplate).toHaveBeenCalledWith(USER, ID, valid);
  });

  it("DELETE deletes the user's template", async () => {
    data.templates.deleteTemplate.mockResolvedValueOnce({ deletedCount: 1 });
    const res = await deleteTemplate(asNext(getRequest(ID_URL)), idParams());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });
    expect(data.templates.deleteTemplate).toHaveBeenCalledWith(USER, ID);
  });
});

describe("workout templates: unknown or malformed id → 404", () => {
  it("GET, PUT and DELETE return 404 when the template isn't the user's", async () => {
    expect((await getTemplate(asNext(getRequest(ID_URL)), idParams())).status).toBe(404);
    expect((await put(valid)).status).toBe(404);
    expect((await deleteTemplate(asNext(getRequest(ID_URL)), idParams())).status).toBe(404);
  });

  it("GET, PUT and DELETE return 404 for an id that isn't an ObjectId, without querying", async () => {
    expect((await getTemplate(asNext(getRequest(`${URL}/abc`)), idParams("abc"))).status).toBe(404);
    expect((await put(valid, "abc")).status).toBe(404);
    expect((await deleteTemplate(asNext(getRequest(`${URL}/abc`)), idParams("abc"))).status).toBe(404);
    expectNoDataAccess();
  });
});
