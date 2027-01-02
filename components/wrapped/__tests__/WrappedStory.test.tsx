import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WrappedStory } from "@/components/wrapped/WrappedStory";
import type { Stat } from "@/lib/stats/types";
import type { WrappedCard } from "@/lib/stats/wrappedScript";

const stat = (id: string, value: Stat["value"]): Stat => ({ id, sourceId: "meals", title: `Title of ${id}`, value, sampleSize: 10 });
const CARDS: WrappedCard[] = [
  {
    id: "intro",
    title: "Your meals",
    section: "fun",
    stats: [{ stat: stat("meals.daysEaten", { kind: "number", value: 30, unit: "days" }), change: 5 }, { stat: stat("meals.topMeals", { kind: "ranking", items: [{ label: "Pasta", value: 1200 }] }) }],
  },
  { id: "calories", title: "Calories", section: "nutrition", stats: [{ stat: stat("meals.avgCalories", { kind: "number", value: 1900, unit: "kcal" }) }] },
];

describe("WrappedStory", () => {
  it("starts on the first card, showing its stats and how they changed", () => {
    const html = renderToStaticMarkup(<WrappedStory cards={CARDS} />);

    expect(html).toContain("Your meals");
    expect(html).toContain("30 days");
    expect(html).toContain("+5 days vs. previous period");
    expect(html).toContain("Pasta</span><span>1,200");
    expect(html).not.toContain("Calories");
    expect(html).toContain(">1 of 2<");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Back/);
    expect(html).toContain("Share this card");
  });

  it("explains an empty story instead of showing cards", () => {
    expect(renderToStaticMarkup(<WrappedStory cards={[]} />)).toContain("Not enough data in this range");
  });
});
