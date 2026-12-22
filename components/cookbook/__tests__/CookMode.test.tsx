import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RecipeStep } from "@/lib/interfaces";
import { CookMode } from "@/components/cookbook/CookMode";

const render = (steps: RecipeStep[]) =>
  renderToStaticMarkup(<CookMode recipeId="r1" title="Chili" steps={steps} onClose={() => {}} onMarkCooked={() => {}} />);

describe("CookMode", () => {
  it("offers to start the step's timer", () => {
    expect(render([{ text: "Simmer", timerSeconds: 600 }])).toContain("Start 10:00 timer");
  });

  it("offers no timer for a step without one", () => {
    expect(render([{ text: "Chop" }])).not.toContain("timer");
  });
});
