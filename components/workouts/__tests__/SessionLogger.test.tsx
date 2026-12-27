import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SessionLogger } from "@/components/workouts/SessionLogger";
import type { SessionExercise } from "@/lib/interfaces";

const render = (initialExercises: SessionExercise[], lastSets: SessionExercise["sets"][]) =>
  renderToStaticMarkup(
    <SessionLogger sessionId="s1" name="Push day" initialExercises={initialExercises} lastSets={lastSets} />
  );

describe("SessionLogger", () => {
  const bench: SessionExercise = {
    exerciseSlug: "bench",
    exerciseName: "Bench Press",
    sets: [
      { enteredUnit: "kg", enteredWeight: 60, weightKg: 60, reps: 8, completed: true },
      { reps: 10, completed: false },
    ],
  };

  it("shows each set with what was done last time, or a dash when there was no such set", () => {
    const html = render([bench], [[{ enteredUnit: "kg", enteredWeight: 57.5, weightKg: 57.5, reps: 8, completed: true }]]);

    expect(html).toContain("Push day");
    expect(html).toContain("Bench Press");
    expect(html).toContain("Set 1 · last 57.5 kg × 8");
    expect(html).toContain("Set 2 · last –");
  });

  it("shows a set's weight in the unit it was entered in, with its reps, and marks ticked sets", () => {
    const html = render([bench], [[]]);

    expect(html).toMatch(/aria-label="Set 1 weight"[^>]*value="60"/);
    expect(html).toMatch(/aria-label="Set 1 reps"[^>]*>8</);
    expect(html).toMatch(/aria-label="Set 2 reps"[^>]*>10</);
    expect(html).toMatch(/aria-label="Untick set" aria-pressed="true"/);
    expect(html).toMatch(/aria-label="Complete set" aria-pressed="false"/);
  });

  it("starts without the not-saved badge", () => {
    expect(render([bench], [[]])).not.toContain("Not saved, retrying");
  });
});
