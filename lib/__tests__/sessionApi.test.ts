import { afterEach, describe, expect, it, vi } from "vitest";
import { putExercises } from "@/lib/workouts/sessionApi";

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
