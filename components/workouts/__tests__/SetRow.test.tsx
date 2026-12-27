import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SetRow } from "@/components/workouts/SetRow";
import type { WorkoutSet } from "@/lib/interfaces";
import { byLabel } from "./elementTree";

const set: WorkoutSet = { enteredUnit: "kg", enteredWeight: 60, weightKg: 60, reps: 8, completed: false };

function row(current: WorkoutSet = set) {
  const onChange = vi.fn();
  const onRemove = vi.fn();
  const tree = SetRow({ set: current, number: 2, last: undefined, onChange, onRemove });
  return { tree, onChange, onRemove, changedTo: () => onChange.mock.calls[0]?.[0] };
}

describe("SetRow", () => {
  it.each([
    ["Set 2 less weight", { enteredWeight: 57.5, weightKg: 57.5 }],
    ["Set 2 more weight", { enteredWeight: 62.5, weightKg: 62.5 }],
    ["Set 2 fewer reps", { reps: 7 }],
    ["Set 2 more reps", { reps: 9 }],
    ["Set 2 done", { completed: true }],
  ])("%s changes the set to %o", (label, change) => {
    const { tree, changedTo } = row();

    (byLabel(tree, label).props.onClick as () => void)();

    expect(changedTo()).toMatchObject({ ...set, ...change });
  });

  it("typing a weight sets it in the set's unit", () => {
    const { tree, changedTo } = row();

    (byLabel(tree, "Set 2 weight").props.onChange as (e: unknown) => void)({ target: { value: "62.5", valueAsNumber: 62.5 } });

    expect(changedTo()).toMatchObject({ enteredUnit: "kg", enteredWeight: 62.5, weightKg: 62.5 });
  });

  it("clearing the weight removes it", () => {
    const { tree, changedTo } = row();

    (byLabel(tree, "Set 2 weight").props.onChange as (e: unknown) => void)({ target: { value: "", valueAsNumber: NaN } });

    expect(changedTo()).not.toHaveProperty("weightKg");
    expect(changedTo()).toMatchObject({ reps: 8, completed: false });
  });

  it("removes the set", () => {
    const { tree, onRemove, onChange } = row();

    (byLabel(tree, "Remove set 2").props.onClick as () => void)();

    expect(onRemove).toHaveBeenCalledOnce();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, "Set 2 · last –"],
    [{ weightKg: 57.5, enteredUnit: "kg", enteredWeight: 57.5, reps: 8, completed: true }, "Set 2 · last 57.5 kg × 8"],
    [{ reps: 12, completed: true }, "Set 2 · last 12 reps"],
  ] as const)("shows last time's set %o as %j", (last, text) => {
    const html = renderToStaticMarkup(<SetRow set={set} number={2} last={last} onChange={() => {}} onRemove={() => {}} />);

    expect(html).toContain(text);
  });

  it("shows the weight in its entered unit, the reps and whether the set is done", () => {
    const { tree } = row({ ...set, completed: true });

    expect(byLabel(tree, "Set 2 weight").props.value).toBe(60);
    expect(byLabel(tree, "Set 2 reps").props.children).toBe(8);
    expect(byLabel(tree, "Set 2 done").props["aria-pressed"]).toBe(true);
  });
});
