import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLastSets, finishSession, localIsoDate, putExercises, startSession } from "@/lib/workouts/sessionApi";

const exercises = [{ exerciseSlug: "bench", exerciseName: "Bench Press", sets: [{ reps: 8, completed: true }] }];

describe("putExercises", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [200, true],
    [400, false],
  ])("PUTs the exercises to the session; a %i reply means saved = %s", async (status, saved) => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal("fetch", fetch);

    await expect(putExercises("s1", exercises)).resolves.toBe(saved);

    expect(fetch).toHaveBeenCalledWith("/api/workouts/sessions/s1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exercises }),
    });
  });
});

describe("localIsoDate", () => {
  it.each([
    [new Date(2026, 0, 5, 0, 1), "2026-01-05"],
    [new Date(2026, 11, 27, 23, 59), "2026-12-27"],
  ])("%s is the local day %s", (date, day) => {
    expect(localIsoDate(date)).toBe(day);
  });
});

describe("startSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const reply = (status: number, body: unknown = {}) => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  it("starts today's session from the template", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 7, 30), toFake: ["Date"] });
    const fetch = reply(201, { insertedId: "new1" });

    await startSession("t1");

    expect(fetch).toHaveBeenCalledWith("/api/workouts/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: "2026-12-27", templateId: "t1" }),
    });
  });

  it.each([
    ["the new session", 201, { insertedId: "new1" }, "new1"],
    ["the unfinished session", 409, { error: "Finish your current workout first.", sessionId: "open1" }, "open1"],
    ["nothing when the template is gone", 404, { error: "Template not found" }, null],
    ["nothing on a server error", 500, {}, null],
  ])("opens %s (%i)", async (_, status, body, opened) => {
    reply(status, body);

    await expect(startSession()).resolves.toBe(opened);
  });

  it.each([
    ["the request fails (offline)", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the reply isn't JSON", async () => new Response("<html>", { status: 201 })],
  ])("opens nothing when %s", async (_, fetch) => {
    vi.stubGlobal("fetch", vi.fn(fetch));

    await expect(startSession()).resolves.toBeNull();
  });
});

describe("finishSession", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [200, true],
    [404, true], // already finished: an earlier finish's reply was lost
    [500, false],
  ])("POSTs to the session's finish route; a %i reply means finished = %s", async (status, finished) => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}", { status }));
    vi.stubGlobal("fetch", fetch);

    await expect(finishSession("s1")).resolves.toBe(finished);

    expect(fetch).toHaveBeenCalledWith("/api/workouts/sessions/s1/finish", { method: "POST" });
  });
});

describe("fetchLastSets", () => {
  afterEach(() => vi.unstubAllGlobals());

  const sets = [{ weightKg: 60, reps: 8, completed: true }];

  it("asks for this exercise's last sets", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(sets)));
    vi.stubGlobal("fetch", fetch);

    await expect(fetchLastSets("user-1 a")).resolves.toEqual(sets);

    expect(fetch).toHaveBeenCalledWith("/api/workouts/exercises/user-1%20a/last", { signal: expect.any(AbortSignal) });
  });

  it.each([
    ["the server says no", () => Promise.resolve(new Response("{}", { status: 500 }))],
    ["the request fails (offline)", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the request times out", () => Promise.reject(new DOMException("signal timed out", "TimeoutError"))],
  ])("is empty when %s", async (_, fetch) => {
    vi.stubGlobal("fetch", vi.fn(fetch));

    await expect(fetchLastSets("bench")).resolves.toEqual([]);
  });
});
