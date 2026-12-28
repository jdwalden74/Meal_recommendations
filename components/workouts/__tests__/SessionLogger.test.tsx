import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionExercise, WorkoutSet } from "@/lib/interfaces";
import { findElements } from "./elementTree";

// SessionLogger is called as a plain function. useState hands back its initial value (or the one in
// `state` for that call) and records each setter in call order: exercises, unsaved, save.
// useEffect records the effect.
const hooks = vi.hoisted(() => ({
  setters: [] as ReturnType<typeof vi.fn>[],
  state: new Map<number, unknown>(),
  effects: [] as (() => unknown)[],
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => {
    const index = hooks.setters.push(vi.fn()) - 1;
    const value = hooks.state.has(index) ? hooks.state.get(index) : typeof initial === "function" ? initial() : initial;
    return [value, hooks.setters[index]];
  },
  useEffect: (effect: () => unknown) => hooks.effects.push(effect),
  useRef: (initial: unknown) => ({ current: initial }),
}));
// SessionLogger's useState calls, in order.
const EXERCISES_STATE = 0;
const UNSAVED_STATE = 1;
const FINISH_STATUS_STATE = 3;
const SUMMARY_STATE = 4;
const SEARCHING_STATE = 5;
const LAST_SETS_STATE = 6;
const REST_END_STATE = 7;
const NOW_STATE = 8;
// Its effects, in order.
const RETRY_EFFECT = 0;
const TICK_EFFECT = 1;
const mocks = vi.hoisted(() => ({
  putExercises: vi.fn(),
  finishSession: vi.fn(),
  fetchLastSets: vi.fn(),
  ExerciseSearchSheet: vi.fn(),
  useTimerAlarm: vi.fn(),
  unlockSound: vi.fn(),
  useWakeLock: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("@/lib/workouts/sessionApi", () => ({
  putExercises: mocks.putExercises,
  finishSession: mocks.finishSession,
  fetchLastSets: mocks.fetchLastSets,
}));
vi.mock("@/components/workouts/ExerciseSearchSheet", () => ({ ExerciseSearchSheet: mocks.ExerciseSearchSheet }));
vi.mock("@/hooks/useTimerAlarm", () => ({ useTimerAlarm: mocks.useTimerAlarm }));
vi.mock("@/hooks/useWakeLock", () => ({ useWakeLock: mocks.useWakeLock }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));

import { FinishCard, SessionLogger, SessionView } from "@/components/workouts/SessionLogger";
import { SetRow } from "@/components/workouts/SetRow";
import { RestBar } from "@/components/workouts/RestBar";

const done: WorkoutSet = { weightKg: 60, reps: 8, completed: true };
const todo: WorkoutSet = { reps: 8, completed: false };
const bench: SessionExercise = { exerciseSlug: "bench", exerciseName: "Bench Press", sets: [done, todo] };
const dips: SessionExercise = { exerciseSlug: "dips", exerciseName: "Dips", sets: [] };

type ViewProps = Parameters<typeof SessionView>[0];
const viewProps = (unsaved = false, finishStatus: ViewProps["finishStatus"] = "idle", editing = false): ViewProps => ({
  name: "Push day",
  exercises: [bench, dips],
  lastSets: { bench: [done] },
  unsaved,
  finishStatus,
  editing,
  onChange: vi.fn(),
  onRemoveExercise: vi.fn(),
  onAddExercise: vi.fn(),
  onFinish: vi.fn(),
});

beforeEach(() => {
  hooks.setters.length = 0;
  hooks.state.clear();
  hooks.effects.length = 0;
  mocks.putExercises.mockReset();
  mocks.finishSession.mockReset();
  mocks.fetchLastSets.mockReset();
  mocks.unlockSound.mockReset();
  mocks.useTimerAlarm.mockReset().mockReturnValue(mocks.unlockSound);
  mocks.useWakeLock.mockReset();
  mocks.replace.mockReset();
});

describe("SessionView", () => {
  const rowsOf = (props: ViewProps) => findElements(SessionView(props), (element) => element.type === SetRow);

  it("gives each set its number and the same set from last time", () => {
    const rows = rowsOf(viewProps());

    expect(rows.map(({ props }) => [props.set, props.number, props.last])).toEqual([
      [done, 1, done],
      [todo, 2, undefined],
    ]);
  });

  it("an exercise added twice shows last time's sets both times", () => {
    const rows = rowsOf({ ...viewProps(), exercises: [bench, bench] });

    expect(rows.map(({ props }) => props.last)).toEqual([done, undefined, done, undefined]);
  });

  it.each([
    ["Remove Dips", "onRemoveExercise", [1]],
    ["Add exercise", "onAddExercise", []],
  ] as const)("%s calls %s", (name, handler, args) => {
    const props = viewProps();
    const [button] = findElements(
      SessionView(props),
      (element) => element.type === "button" && (element.props["aria-label"] === name || [element.props.children].flat().includes(name))
    );

    (button.props.onClick as () => void)();

    expect(props[handler]).toHaveBeenCalledWith(...args);
  });

  it.each([
    [29, true],
    [30, false],
  ])("with %i exercises, Add exercise is offered: %s (a session holds at most 30)", (count, offered) => {
    const html = renderToStaticMarkup(<SessionView {...viewProps()} exercises={Array(count).fill(dips)} />);

    expect(html.includes("Add exercise")).toBe(offered);
  });

  it("a changed set replaces that set of that exercise", () => {
    const props = viewProps();
    const changed = { ...todo, completed: true };

    (rowsOf(props)[1].props.onChange as (set: WorkoutSet) => void)(changed);

    expect(props.onChange).toHaveBeenCalledWith(0, [done, changed]);
  });

  it("a removed set leaves the others", () => {
    const props = viewProps();

    (rowsOf(props)[0].props.onRemove as () => void)();

    expect(props.onChange).toHaveBeenCalledWith(0, [todo]);
  });

  it("+ Set adds a set copying the last one, to that exercise only", () => {
    const props = viewProps();
    const addButtons = findElements(SessionView(props), (element) => element.props.children === "+ Set");

    (addButtons[1].props.onClick as () => void)();

    expect(props.onChange).toHaveBeenCalledWith(1, [{ completed: false }]);
  });

  it.each([
    [false, false],
    [true, true],
  ])("unsaved %s → 'Not saved, retrying' badge shown: %s", (unsaved, shown) => {
    expect(renderToStaticMarkup(<SessionView {...viewProps(unsaved)} />).includes("Not saved, retrying")).toBe(shown);
  });

  it("Finish workout calls onFinish", () => {
    const props = viewProps();
    const [finish] = findElements(SessionView(props), (element) => element.props.children === "Finish workout");

    (finish.props.onClick as () => void)();

    expect(props.onFinish).toHaveBeenCalledOnce();
  });

  it.each([
    ["idle", false, false],
    ["finishing", true, false],
    ["failed", false, true],
  ] as const)("while %s: Finish disabled %s, 'Couldn't finish' shown %s", (finishStatus, disabled, shown) => {
    const props = viewProps(false, finishStatus);
    const [finish] = findElements(SessionView(props), (element) => element.props.children === "Finish workout");

    expect(finish.props.disabled).toBe(disabled);
    expect(renderToStaticMarkup(<SessionView {...props} />).includes("finish the workout")).toBe(shown);
  });

  it("when editing, the button is 'Done editing' and a failure says the changes weren't saved", () => {
    const props = viewProps(false, "failed", true);
    const html = renderToStaticMarkup(<SessionView {...props} />);

    expect(html).toContain(">Done editing</button>");
    expect(html).not.toContain("Finish workout");
    expect(html).toContain("Couldn&#x27;t save your changes.");
  });
});

describe("FinishCard", () => {
  it.each([
    [{ minutes: 52, sets: 12, volumeKg: 2268 }, "52 min · 12 sets · 5000 lb lifted"],
    [{ minutes: 3, sets: 1, volumeKg: 0 }, "3 min · 1 set · 0 lb lifted"],
  ])("shows %o as %j", (summary, text) => {
    const html = renderToStaticMarkup(<FinishCard name="Push day" summary={summary} />);

    expect(html).toContain("Push day done");
    expect(html).toContain(text);
    expect(html).toContain('href="/workouts"');
  });
});

describe("SessionLogger", () => {
  const STARTED = new Date("2026-12-27T10:00:00Z");
  // One render: the hooks then hold this render's setters and effect.
  const open = (editing = false) => {
    hooks.setters.length = 0;
    hooks.effects.length = 0;
    return SessionLogger({ sessionId: "s1", name: "Push day", startedAt: STARTED, initialExercises: [bench, dips], initialLastSets: { bench: [done] }, editing });
  };
  const viewOf = (element: ReactNode) => findElements(element, (child) => child.type === SessionView)[0];
  const [setExercises, setUnsaved] = [() => hooks.setters[EXERCISES_STATE], () => hooks.setters[UNSAVED_STATE]];

  afterEach(() => vi.unstubAllGlobals());

  it("an edit shows the new exercises and saves them to this session", async () => {
    mocks.putExercises.mockResolvedValue(true);
    const changed = { ...todo, completed: true };

    (viewOf(open()).props.onChange as ViewProps["onChange"])(0, [done, changed]);

    const next = [{ ...bench, sets: [done, changed] }, dips];
    expect(setExercises()).toHaveBeenCalledWith(next);
    expect(mocks.putExercises).toHaveBeenCalledWith("s1", next);
    await vi.waitFor(() => expect(setUnsaved()).toHaveBeenLastCalledWith(false));
  });

  it("a failed save marks the session unsaved", async () => {
    mocks.putExercises.mockResolvedValue(false);

    (viewOf(open()).props.onChange as ViewProps["onChange"])(1, [todo]);

    await vi.waitFor(() => expect(setUnsaved()).toHaveBeenLastCalledWith(true));
  });

  it("while unsaved, coming back to the page saves the exercises again, until the effect is cleaned up", () => {
    mocks.putExercises.mockResolvedValue(true);
    const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", page);
    hooks.state.set(UNSAVED_STATE, true);

    open();
    const cleanup = hooks.effects[RETRY_EFFECT]() as () => void;
    page.dispatchEvent(new Event("visibilitychange"));
    cleanup();
    page.dispatchEvent(new Event("visibilitychange"));

    expect(mocks.putExercises).toHaveBeenCalledOnce();
    expect(mocks.putExercises).toHaveBeenCalledWith("s1", [bench, dips]);
  });

  it("while saved, coming back to the page does nothing", () => {
    open();

    expect(hooks.effects[RETRY_EFFECT]()).toBeUndefined();
  });

  describe("finishing", () => {
    const finish = () => (viewOf(open()).props.onFinish as () => Promise<void>)();
    const [setFinishStatus, setSummary] = [() => hooks.setters[FINISH_STATUS_STATE], () => hooks.setters[SUMMARY_STATE]];

    it("saves the latest sets, finishes the session and shows the summary", async () => {
      mocks.putExercises.mockResolvedValue(true);
      mocks.finishSession.mockResolvedValue(true);

      await finish();

      expect(mocks.putExercises).toHaveBeenCalledWith("s1", [bench, dips]);
      expect(mocks.finishSession).toHaveBeenCalledWith("s1");
      expect(setFinishStatus().mock.calls).toEqual([["finishing"]]);
      expect(setSummary()).toHaveBeenCalledWith(expect.objectContaining({ sets: 1, volumeKg: 480 }));
    });

    it.each([
      ["the last save fails", () => Promise.resolve(false), () => Promise.resolve(true), false],
      ["the last save can't be sent (offline)", () => Promise.reject(new TypeError("Failed to fetch")), () => Promise.resolve(true), false],
      ["finishing fails", () => Promise.resolve(true), () => Promise.resolve(false), true],
      ["finishing can't be sent (offline)", () => Promise.resolve(true), () => Promise.reject(new TypeError("Failed to fetch")), true],
    ])("when %s it says so and stays on the session", async (_, save, finishResult, finishCalled) => {
      mocks.putExercises.mockImplementation(save);
      mocks.finishSession.mockImplementation(finishResult);

      await finish();

      expect(mocks.finishSession).toHaveBeenCalledTimes(finishCalled ? 1 : 0);
      expect(setFinishStatus().mock.calls).toEqual([["finishing"], ["failed"]]);
      expect(setSummary()).not.toHaveBeenCalled();
    });

    it("once finished, shows the finish card instead of the sets", () => {
      const summary = { minutes: 40, sets: 9, volumeKg: 1000 };
      hooks.state.set(SUMMARY_STATE, summary);

      expect(open()).toEqual(<FinishCard name="Push day" summary={summary} />);
    });
  });

  describe("editing a finished session", () => {
    const doneEditing = () => (viewOf(open(true)).props.onFinish as () => Promise<void>)();
    const setFinishStatus = () => hooks.setters[FINISH_STATUS_STATE];

    it.each([true, false])("passes editing=%s to the view", (editing) => {
      expect(viewOf(open(editing)).props.editing).toBe(editing);
    });

    it("Done editing saves the latest sets and goes back to the session, without finishing it again", async () => {
      mocks.putExercises.mockResolvedValue(true);

      await doneEditing();

      expect(mocks.putExercises).toHaveBeenCalledWith("s1", [bench, dips]);
      expect(mocks.finishSession).not.toHaveBeenCalled();
      expect(setFinishStatus().mock.calls).toEqual([["finishing"]]);
      expect(mocks.replace).toHaveBeenCalledWith("/workouts/session/s1"); // replace: Back mustn't reopen the editor
    });

    it.each([
      ["the save fails", () => Promise.resolve(false)],
      ["the save can't be sent (offline)", () => Promise.reject(new TypeError("Failed to fetch"))],
    ])("when %s it says so and stays", async (_, save) => {
      mocks.putExercises.mockImplementation(save);

      await doneEditing();

      expect(setFinishStatus().mock.calls).toEqual([["finishing"], ["failed"]]);
      expect(mocks.replace).not.toHaveBeenCalled();
    });

    it("ticking a set saves it but starts no rest", () => {
      mocks.putExercises.mockResolvedValue(true);

      (viewOf(open(true)).props.onChange as ViewProps["onChange"])(1, [{ ...todo, completed: true }]);

      expect(mocks.putExercises).toHaveBeenCalledWith("s1", [bench, { ...dips, sets: [{ ...todo, completed: true }] }]);
      expect(hooks.setters[REST_END_STATE]).not.toHaveBeenCalled();
      expect(mocks.unlockSound).not.toHaveBeenCalled();
    });
  });

  describe("exercises", () => {
    const view = () => viewOf(open()).props as unknown as ViewProps;
    const sheet = () => findElements(open(), (element) => element.type === mocks.ExerciseSearchSheet)[0];
    const setSearching = () => hooks.setters[SEARCHING_STATE];

    beforeEach(() => mocks.putExercises.mockResolvedValue(true));

    it("Add exercise opens the library; closing it closes it", () => {
      expect(sheet()).toBeUndefined();
      view().onAddExercise();
      expect(setSearching()).toHaveBeenLastCalledWith(true);

      hooks.state.set(SEARCHING_STATE, true);
      (sheet().props.onClose as () => void)();
      expect(setSearching()).toHaveBeenLastCalledWith(false);
    });

    it.each([
      ["what was done last time", [done], [{ weightKg: 60, reps: 8, completed: false }]],
      ["one empty set when there's no history", [], [{ completed: false }]],
    ])("picking an exercise adds it with %s, shows last time's sets, saves, and closes the library", async (_, last, sets) => {
      mocks.fetchLastSets.mockResolvedValueOnce(last);
      hooks.state.set(SEARCHING_STATE, true);

      await (sheet().props.onPick as (exercise: unknown) => Promise<void>)({ slug: "squat", name: "Squat" });

      const next = [bench, dips, { exerciseSlug: "squat", exerciseName: "Squat", sets }];
      expect(mocks.fetchLastSets).toHaveBeenCalledWith("squat");
      expect(hooks.setters[LAST_SETS_STATE]).toHaveBeenCalledWith({ bench: [done], squat: last });
      expect(setExercises()).toHaveBeenCalledWith(next);
      expect(mocks.putExercises).toHaveBeenCalledWith("s1", next);
      expect(setSearching()).toHaveBeenLastCalledWith(false);
    });

    it("while a pick's last sets load, another pick and closing the library are ignored", async () => {
      let resolve: (sets: WorkoutSet[]) => void = () => {};
      mocks.fetchLastSets.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      hooks.state.set(SEARCHING_STATE, true);
      const { onPick, onClose } = sheet().props as { onPick: (exercise: unknown) => Promise<void>; onClose: () => void };

      const first = onPick({ slug: "squat", name: "Squat" });
      await onPick({ slug: "dips", name: "Dips" });
      onClose();
      expect(setSearching()).not.toHaveBeenCalled();
      resolve([]);
      await first;

      expect(mocks.fetchLastSets).toHaveBeenCalledOnce();
      expect(mocks.putExercises).toHaveBeenCalledOnce();
      expect(setSearching().mock.calls).toEqual([[false]]);

      onClose(); // once added, closing works again
      expect(setSearching().mock.calls).toEqual([[false], [false]]);
    });

    it.each([
      ["with no done sets, without asking", 1, undefined, [bench]],
      ["with done sets, once confirmed", 0, true, [dips]],
    ])("removes an exercise %s", (_, index, confirmed, left) => {
      const confirm = vi.fn(() => confirmed);
      vi.stubGlobal("confirm", confirm);

      view().onRemoveExercise(index);

      expect(confirm).toHaveBeenCalledTimes(confirmed === undefined ? 0 : 1);
      expect(mocks.putExercises).toHaveBeenCalledWith("s1", left);
    });

    it("keeps an exercise with done sets when removing it isn't confirmed", () => {
      vi.stubGlobal("confirm", vi.fn(() => false));

      view().onRemoveExercise(0);

      expect(setExercises()).not.toHaveBeenCalled();
      expect(mocks.putExercises).not.toHaveBeenCalled();
    });
  });

  describe("rest timer and screen", () => {
    const NOW = 1_000_000;
    const restBar = () => findElements(open(), (element) => element.type === RestBar)[0];
    const [setRestEnd, setNow] = [() => hooks.setters[REST_END_STATE], () => hooks.setters[NOW_STATE]];

    beforeEach(() => {
      mocks.putExercises.mockResolvedValue(true);
      vi.useFakeTimers({ now: NOW });
    });
    afterEach(() => vi.useRealTimers());

    it("keeps the screen on", () => {
      open();

      expect(mocks.useWakeLock).toHaveBeenCalled();
    });

    it("ticking a set unlocks the alarm's sound and starts the exercise's rest", () => {
      (viewOf(open()).props.onChange as ViewProps["onChange"])(1, [{ ...todo, completed: true }]);

      expect(mocks.unlockSound).toHaveBeenCalledOnce();
      expect(setRestEnd()).toHaveBeenCalledWith(NOW + 120_000); // dips has no rest of its own: the default
      expect(setNow()).toHaveBeenCalledWith(NOW);
    });

    it("an edit that ticks no set starts no rest", () => {
      (viewOf(open()).props.onChange as ViewProps["onChange"])(0, [done, { ...todo, reps: 9 }]);

      expect(mocks.unlockSound).not.toHaveBeenCalled();
      expect(setRestEnd()).not.toHaveBeenCalled();
    });

    it.each([
      [null, NOW, undefined, false],
      [NOW + 30_000, NOW, 30, false],
      [NOW + 30_000, NOW + 30_000, 0, true],
    ])("rest ending at %s, now %i: bar shows %s s left, alarm ringing %s", (restEnd, now, secondsLeft, ringing) => {
      hooks.state.set(REST_END_STATE, restEnd);
      hooks.state.set(NOW_STATE, now);

      expect(restBar()?.props.secondsLeft).toBe(secondsLeft);
      expect(mocks.useTimerAlarm).toHaveBeenLastCalledWith(ringing);
    });

    it("dismissing the bar ends the rest", () => {
      hooks.state.set(REST_END_STATE, NOW + 30_000);

      (restBar().props.onDismiss as () => void)();

      expect(setRestEnd()).toHaveBeenCalledWith(null);
    });

    it("while resting, the clock ticks every second until cleaned up", () => {
      hooks.state.set(REST_END_STATE, NOW + 30_000);
      open();
      const cleanup = hooks.effects[TICK_EFFECT]() as () => void;

      vi.advanceTimersByTime(2_000);
      cleanup();
      vi.advanceTimersByTime(5_000);

      expect(setNow().mock.calls).toEqual([[NOW + 1_000], [NOW + 2_000]]);
    });

    it("with no rest running, the clock doesn't tick", () => {
      open();

      expect(hooks.effects[TICK_EFFECT]()).toBeUndefined();
    });

    it("finishing ends the rest, so the alarm can't ring on the finish card", async () => {
      mocks.finishSession.mockResolvedValue(true);

      await (viewOf(open()).props.onFinish as () => Promise<void>)();

      expect(setRestEnd()).toHaveBeenCalledWith(null);
    });
  });
});
