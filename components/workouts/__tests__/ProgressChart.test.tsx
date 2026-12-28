import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProgressPoint } from "@/lib/workouts/exerciseProgress";
import { toKg } from "@/lib/workouts/units";
import { findElements } from "./elementTree";

// ProgressChart is called as a plain function; its one useState (the tab) returns `tab.value`.
const tab = vi.hoisted(() => ({ value: undefined as string | undefined, setTab: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => [tab.value ?? initial, tab.setTab],
}));

import { ProgressChart } from "@/components/workouts/ProgressChart";

const point = (date: string, e1rmLb: number | null, bestLb: number): ProgressPoint => ({
  sessionId: date,
  date,
  e1rmKg: e1rmLb === null ? null : toKg(e1rmLb, "lb"),
  bestSet: { weightKg: toKg(bestLb, "lb"), reps: 5 },
  volumeKg: toKg(bestLb * 5, "lb"),
});
const POINTS = [point("2026-12-26", 250, 222.5), point("2026-12-19", 230, 200)];

const render = (points = POINTS) => renderToStaticMarkup(ProgressChart({ points }));
const titles = (html: string) => [...html.matchAll(/<title>([^<]*)<\/title>/g)].map(([, title]) => title);

beforeEach(() => {
  tab.value = undefined;
  tab.setTab.mockClear();
});

describe("ProgressChart", () => {
  it("opens on estimated 1RM, oldest session first, labelled with its range", () => {
    const html = render();

    expect(html).toMatch(/aria-pressed="true"[^>]*>Est\. 1RM</);
    expect(html).toContain('aria-label="Est. 1RM from 230 lb to 250 lb"');
    expect(titles(html)).toEqual(["Sat, Dec 19: 230 lb", "Sat, Dec 26: 250 lb"]);
    expect(html).toContain("Low 230 lb");
    expect(html).toContain("High 250 lb");
  });

  it("shows best sets as lifted, to one decimal", () => {
    tab.value = "bestSet";
    expect(titles(render())).toEqual(["Sat, Dec 19: 200 lb", "Sat, Dec 26: 222.5 lb"]);
  });

  it.each([
    ["Est. 1RM", "e1rm"],
    ["Best set", "bestSet"],
    ["Volume", "volume"],
  ])("the %s tab switches to that metric", (label, metric) => {
    const [button] = findElements(ProgressChart({ points: POINTS }), (element) => element.type === "button" && element.props.children === label);

    (button.props.onClick as () => void)();

    expect(tab.setTab).toHaveBeenCalledWith(metric);
  });

  it("says so instead of drawing when no session has a value for the tab", () => {
    const html = render([point("2026-12-26", null, 200)]);

    expect(html).toContain("No Est. 1RM to chart yet.");
    expect(html).not.toContain("<svg");
  });
});
