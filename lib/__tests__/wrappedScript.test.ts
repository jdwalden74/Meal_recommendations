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
    expect(cardIds([number("ratings.count", sampleSize, sampleSize)])).toEqual(expected);
  });

  it("shows a card's other stats that exist, in script order", () => {
    const [card] = buildStory([text("ratings.favourite", "Pasta"), number("ratings.count", 4)]);
    expect(card.stats.map(({ stat }) => stat.id)).toEqual(["ratings.count", "ratings.favourite"]);
  });

  it("leaves out a stat from too few records but keeps the card: many ratings, the favourite rated once", () => {
    const [card] = buildStory([number("ratings.count", 40, 40), number("ratings.average", 3.9, 40), text("ratings.favourite", "Pasta", 1)]);
    expect(card.stats.map(({ stat }) => stat.id)).toEqual(["ratings.count", "ratings.average"]);
  });

  it("skips a card whose lead stat is an empty count, like a 0-day streak", () => {
    expect(cardIds([number("meals.longestFullStreak", 0)])).toEqual([]);
  });

  it("leaves out other stats that are empty counts, like 0 snacks", () => {
    const split = { ...number("meals.caloriesByMealType", 0), value: { kind: "ranking" as const, items: [{ label: "dinner", value: 9000 }] } };
    const [card] = buildStory([split, number("meals.snacks", 0)]);
    expect(card.stats.map(({ stat }) => stat.id)).toEqual(["meals.caloriesByMealType"]);
  });

  it("gives each number stat its change from the previous period", () => {
    const [card] = buildStory(
      [number("meals.daysEaten", 30), number("meals.mealsEaten", 80)],
      [number("meals.daysEaten", 25), number("meals.mealsEaten", 90)]
    );
    expect(card.stats.map(({ change }) => change)).toEqual([5, -10]);
  });

  it("rounds a change to 1 decimal", () => {
    const [card] = buildStory([number("ratings.count", 5), number("ratings.average", 4.2)], [number("ratings.average", 4)]);
    expect(card.stats[1].change).toBe(0.2);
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
    const [card] = buildStory([number("ratings.count", 5), text("ratings.favourite", "Pasta")], [text("ratings.favourite", "Soup")]);
    expect(card.stats[1]).toEqual({ stat: text("ratings.favourite", "Pasta") });
  });

  it.each([
    ["no previous period", [], false],
    ["a previous period without meals", [number("ratings.count", 3)], false],
    ["a previous period with meals", [number("meals.daysEaten", 20)], true],
  ])('shows "new meals" only next to a previous period with meals: %s', (_label, previous, shown) => {
    expect(cardIds([number("meals.newMeals", 12)], previous).includes("newMeals")).toBe(shown);
  });
});
