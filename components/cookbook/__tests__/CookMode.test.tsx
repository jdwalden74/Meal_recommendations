import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecipeStep } from "@/lib/interfaces";
import { timersStorageKey } from "@/lib/cookTimers";
import { CookMode } from "@/components/cookbook/CookMode";

const RECIPE_ID = "r1";
const TEN_MIN = 10 * 60_000;

const render = (steps: RecipeStep[]) =>
  renderToStaticMarkup(
    <CookMode recipeId={RECIPE_ID} title="Chili" steps={steps} onClose={() => {}} onMarkCooked={() => {}} />
  );

/** Puts running timers in a stubbed localStorage, as an earlier visit to this recipe would have left them. */
function saveTimers(stepIndexes: number[]) {
  const timers = stepIndexes.map((stepIndex) => ({
    stepIndex,
    label: `Saved ${stepIndex}`,
    durationMs: TEN_MIN,
    endsAt: Date.now() + TEN_MIN,
    remainingMs: TEN_MIN,
    status: "running",
  }));
  const store: Record<string, string> = { [timersStorageKey(RECIPE_ID)]: JSON.stringify(timers) };
  vi.stubGlobal("localStorage", { getItem: (key: string) => store[key] ?? null, setItem: vi.fn(), removeItem: vi.fn() });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CookMode", () => {
  it("offers to start the step's timer", () => {
    expect(render([{ text: "Simmer", timerSeconds: 600 }])).toContain("Start 10:00 timer");
  });

  it.each([
    ["the step's own timer over its text", { text: "Simmer 5 minutes", timerSeconds: 600 }, "Start 10:00 timer"],
    ["a length from a step's text when it has no timer", { text: "Simmer 5 minutes" }, "Start 5:00 timer"],
  ])("offers %s", (_label, step, button) => {
    expect(render([step])).toContain(button);
  });

  it("offers no timer for a step without one or any length in its text", () => {
    expect(render([{ text: "Chop" }])).not.toContain("timer");
  });

  it("restores saved timers for steps the recipe still has, and drops the rest", () => {
    saveTimers([0, 3]);

    const html = render([{ text: "Simmer", timerSeconds: 600 }, { text: "Serve" }]);

    expect(html).toContain("Saved 0");
    expect(html).not.toContain("Saved 3");
    expect(html).not.toContain("Start 10:00 timer");
  });
});
