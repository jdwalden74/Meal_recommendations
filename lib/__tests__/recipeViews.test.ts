import { describe, expect, it } from "vitest";
import { isInMyCookbook } from "@/lib/recipeViews";

describe("isInMyCookbook", () => {
  it.each([
    ["a recipe the user wrote (no source)", {}, true],
    ["a manual recipe", { source: "manual" as const }, true],
    ["a generated recipe saved to the cookbook", { source: "generated" as const, savedToCookbook: true }, true],
    ["an unsaved generated recipe", { source: "generated" as const }, false],
    ["a generated recipe explicitly not saved", { source: "generated" as const, savedToCookbook: false }, false],
  ])("%s → %s", (_case, recipe, expected) => {
    expect(isInMyCookbook(recipe)).toBe(expected);
  });
});
