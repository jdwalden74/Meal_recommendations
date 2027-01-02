import { describe, expect, it } from "vitest";
import type { Stat } from "@/lib/stats/types";
import { MIN_SAMPLE_SIZE, WRAPPED_SCRIPT, buildStory } from "@/lib/stats/wrappedScript";

const number = (id: string, value: number, sampleSize = 10): Stat => ({
  id,
  sourceId: id.split(".")[0],
  title: id,
  value: { kind: "number", value },
  sampleSize,
});
const text = (id: string, value: string, sampleSize = 10): Stat => ({ ...number(id, 0, sampleSize), value: { kind: "text", value } });
const cardIds = (stats: Stat[], previous?: Stat[]) => buildStory(stats, previous).map((card) => card.id);

describe("WRAPPED_SCRIPT", () => {
  it("puts every fun card before the nutrition section", () => {
    const sections = WRAPPED_SCRIPT.map((card) => card.section);
    expect(sections.slice(sections.indexOf("nutrition"))).not.toContain("fun");
  });
});

describe("buildStory", () => {
  it("has no cards without stats", () => {
    expect(buildStory([])).toEqual([]);
  });

  it("shows the cards whose lead stat exists, in script order, whatever order the stats came in", () => {
    expect(cardIds([number("meals.avgCalories", 1900), number("ratings.count", 4), text("ratings.favourite", "Pasta"), number("meals.daysEaten", 30)]))
      .toEqual(["intro", "ratings", "calories"]);
  });

  it.each([
    [MIN_SAMPLE_SIZE - 1, []],
    [MIN_SAMPLE_SIZE, ["ratings"]],
  ])("skips a card whose lead stat comes from too few records (sample of %i)", (sampleSize, expected) => {
    expect(cardIds([text("ratings.favourite", "Pasta", sampleSize)])).toEqual(expected);
  });

  it("shows a card's other stats that exist, in script order", () => {
    const [card] = buildStory([number("ratings.count", 4), text("ratings.favourite", "Pasta")]);
    expect(card.stats.map(({ stat }) => stat.id)).toEqual(["ratings.favourite", "ratings.count"]);
  });

  it("gives each number stat its change from the previous period", () => {
    const [card] = buildStory(
      [number("meals.daysEaten", 30), number("meals.mealsEaten", 80)],
      [number("meals.daysEaten", 25), number("meals.mealsEaten", 90)]
    );
    expect(card.stats.map(({ change }) => change)).toEqual([5, -10]);
  });

  it.each([
    ["no previous period", undefined],
    ["the stat missing from the previous period", [number("meals.mealsEaten", 90)]],
    ["a previous stat that isn't a number", [text("meals.daysEaten", "thirty")]],
  ])("gives no change with %s", (_label, previous) => {
    const [card] = buildStory([number("meals.daysEaten", 30)], previous);
    expect(card.stats[0]).not.toHaveProperty("change");
  });

  it("gives text stats no change", () => {
    const [card] = buildStory([text("ratings.favourite", "Pasta")], [text("ratings.favourite", "Soup")]);
    expect(card.stats[0]).toEqual({ stat: text("ratings.favourite", "Pasta") });
  });

  it.each([
    ["no previous period", [], false],
    ["a previous period without meals", [number("ratings.count", 3)], false],
    ["a previous period with meals", [number("meals.daysEaten", 20)], true],
  ])('shows "new meals" only next to a previous period with meals: %s', (_label, previous, shown) => {
    expect(cardIds([number("meals.newMeals", 12)], previous).includes("newMeals")).toBe(shown);
  });
});
