import { type ReactNode, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { type CookTimer, cookTimersReducer } from "@/lib/cookTimers";
import { TimerTray } from "@/components/cookbook/TimerTray";

const NOW = 1_000_000;
const TEN_MIN = 10 * 60_000;

const started = (stepIndex: number, label: string, durationMs = TEN_MIN): CookTimer[] =>
  cookTimersReducer([], { type: "start", stepIndex, label, durationMs, now: NOW });

const paused = cookTimersReducer(started(2, "Simmer"), { type: "pause", stepIndex: 2, now: NOW });
const done = cookTimersReducer(started(2, "Simmer", 60_000), { type: "tick", now: NOW + 60_000 });

type ButtonProps = { onClick: () => void; "aria-label"?: string; children?: ReactNode };

const textOf = (node: ReactNode): string =>
  isValidElement<{ children?: ReactNode }>(node)
    ? textOf(node.props.children)
    : Array.isArray(node)
      ? node.map(textOf).join("")
      : typeof node === "string" || typeof node === "number" ? String(node) : "";

/** The tray's buttons by name (aria-label, else their text), found by walking its element tree. */
function buttonsOf(node: ReactNode, found = new Map<string, () => void>()) {
  if (Array.isArray(node)) node.forEach((child) => buttonsOf(child, found));
  if (!isValidElement<ButtonProps>(node)) return found;
  if (node.type === "button") found.set(node.props["aria-label"] ?? textOf(node.props.children), node.props.onClick);
  return buttonsOf(node.props.children, found);
}

/** Clicks the named button in a tray showing `timers`; returns what it dispatched and where it jumped. */
function click(timers: CookTimer[], name: string) {
  const dispatch = vi.fn();
  const onJumpToStep = vi.fn();
  const button = buttonsOf(TimerTray({ timers, now: NOW, dispatch, onJumpToStep })).get(name);
  if (!button) throw new Error(`no "${name}" button`);
  button();
  return { dispatched: dispatch.mock.calls.map(([action]) => action), jumpedTo: onJumpToStep.mock.calls.flat() };
}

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

  it("shows a banner with +1 min and Dismiss for a finished timer", () => {
    const html = render(done, NOW + 60_000);

    expect(html).toContain("Simmer is done");
    expect(html).toContain("+1 min");
    expect(html).toContain("Dismiss");
    expect(html).not.toContain('aria-label="Pause Simmer"');
  });

  it.each([
    ["Pause Simmer", started(2, "Simmer"), { type: "pause", stepIndex: 2, now: expect.any(Number) }],
    ["Resume Simmer", paused, { type: "resume", stepIndex: 2, now: expect.any(Number) }],
    ["Reset Simmer", paused, { type: "reset", stepIndex: 2 }],
    ["Remove Simmer", paused, { type: "dismiss", stepIndex: 2 }],
    ["+1 min", done, { type: "addMinute", stepIndex: 2, now: expect.any(Number) }],
    ["Dismiss", done, { type: "dismiss", stepIndex: 2 }],
  ])("%s dispatches its action", (name, timers, action) => {
    expect(click(timers, name).dispatched).toEqual([action]);
  });

  it("jumps to a timer's step when its label is tapped", () => {
    expect(click(paused, "Simmer 10:00").jumpedTo).toEqual([2]);
  });
});
