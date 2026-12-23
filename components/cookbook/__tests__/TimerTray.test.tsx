import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type CookTimer, cookTimersReducer } from "@/lib/cookTimers";
import { TimerTray } from "@/components/cookbook/TimerTray";

const NOW = 1_000_000;
const TEN_MIN = 10 * 60_000;

const started = (stepIndex: number, label: string, durationMs = TEN_MIN): CookTimer[] =>
  cookTimersReducer([], { type: "start", stepIndex, label, durationMs, now: NOW });

const render = (timers: CookTimer[], now = NOW) =>
  renderToStaticMarkup(<TimerTray timers={timers} now={now} dispatch={() => {}} onJumpToStep={() => {}} />);

describe("TimerTray", () => {
  it("shows no list and no banner when there are no timers", () => {
    const html = render([]);

    expect(html).not.toContain("<ul");
    expect(html).not.toContain("is done");
  });

  it("shows each timer's label and time left, rounded up to the second", () => {
    const html = render(started(0, "Simmer"), NOW + 60_000 - 500);

    expect(html).toContain("Simmer");
    expect(html).toContain("9:01");
    expect(html).toContain('aria-label="Pause Simmer"');
    expect(html).not.toContain("is done");
  });

  it("offers Resume for a paused timer", () => {
    const paused = cookTimersReducer(started(0, "Simmer"), { type: "pause", stepIndex: 0, now: NOW });

    expect(render(paused)).toContain('aria-label="Resume Simmer"');
  });

  it("shows a banner with +1 min and Dismiss for a finished timer", () => {
    const done = cookTimersReducer(started(0, "Bake", 60_000), { type: "tick", now: NOW + 60_000 });

    const html = render(done, NOW + 60_000);

    expect(html).toContain("Bake is done");
    expect(html).toContain("+1 min");
    expect(html).toContain("Dismiss");
    expect(html).not.toContain('aria-label="Pause Bake"');
  });
});
