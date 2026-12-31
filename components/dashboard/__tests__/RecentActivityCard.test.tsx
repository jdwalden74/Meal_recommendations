import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecentActivityCard } from "@/components/dashboard/RecentActivityCard";

const render = (days: { date: string; steps: number; activeCalories: number }[]) =>
  renderToStaticMarkup(<RecentActivityCard days={days} />);

describe("RecentActivityCard", () => {
  it("shows each day's steps and active calories, rounded", () => {
    const html = render([
      { date: "2026-12-14", steps: 8412.4, activeCalories: 519.6 },
      { date: "2026-12-16", steps: 12000, activeCalories: 0 },
    ]);
    expect(html).toContain("Recent activity");
    expect(html).toContain("Mon, Dec 14");
    expect(html).toContain("8,412 steps · 520 active kcal");
    expect(html).toContain("Wed, Dec 16");
    expect(html).toContain("12,000 steps · 0 active kcal");
  });

  it("leaves out a day with only an in-app workout (0 steps, 0 kcal)", () => {
    const html = render([
      { date: "2026-12-14", steps: 0, activeCalories: 0 },
      { date: "2026-12-15", steps: 3000, activeCalories: 100 },
    ]);
    expect(html).not.toContain("Dec 14");
    expect(html).toContain("Tue, Dec 15");
  });

  it.each([
    ["no days", []],
    ["only days with nothing measured", [{ date: "2026-12-14", steps: 0, activeCalories: 0 }]],
  ])("renders nothing with %s", (_label, days) => {
    expect(render(days)).toBe("");
  });
});
