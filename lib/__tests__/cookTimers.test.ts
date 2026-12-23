import { describe, expect, it, vi } from "vitest";
import {
  type CookTimer,
  type CookTimerAction,
  cookTimersReducer,
  loadTimers,
  restoreTimers,
  saveTimers,
  confirmStopTimers,
  timeLeftMs,
  timersStorageKey,
} from "@/lib/cookTimers";

const T0 = 1_000_000; // an arbitrary "now" in epoch ms
const STEP_COUNT = 5;
const TEN_MIN = 10 * 60_000;

const start = (stepIndex: number, durationMs = TEN_MIN, now = T0): CookTimerAction => ({
  type: "start",
  stepIndex,
  label: `Step ${stepIndex + 1}`,
  durationMs,
  now,
});

const run = (actions: CookTimerAction[], from: CookTimer[] = []) => actions.reduce(cookTimersReducer, from);

describe("cookTimersReducer", () => {
  it("starts a running timer that ends after its duration", () => {
    const [timer] = run([start(0)]);

    expect(timer).toEqual({
      stepIndex: 0,
      label: "Step 1",
      durationMs: TEN_MIN,
      status: "running",
      endsAt: T0 + TEN_MIN,
      remainingMs: TEN_MIN,
    });
    expect(timeLeftMs(timer, T0 + 60_000)).toBe(TEN_MIN - 60_000);
  });

  it("keeps several timers at once, one per step", () => {
    const timers = run([start(0), start(2, 5 * 60_000), start(0, 60_000, T0 + 1)]);

    expect(timers.map((t) => [t.stepIndex, t.durationMs])).toEqual([
      [2, 5 * 60_000],
      [0, 60_000],
    ]);
  });

  it("pauses with the time left, and resumes from it", () => {
    const paused = run([start(0), { type: "pause", stepIndex: 0, now: T0 + 4 * 60_000 }]);
    expect(paused[0]).toMatchObject({ status: "paused", endsAt: null, remainingMs: 6 * 60_000 });
    expect(timeLeftMs(paused[0], T0 + 99 * 60_000)).toBe(6 * 60_000);

    const resumed = run([{ type: "resume", stepIndex: 0, now: T0 + 20 * 60_000 }], paused);
    expect(resumed[0]).toMatchObject({ status: "running", endsAt: T0 + 26 * 60_000 });
  });

  it("only changes the timer for the given step", () => {
    const timers = run([start(0), start(1), { type: "pause", stepIndex: 1, now: T0 + 1_000 }]);

    expect(timers.map((t) => t.status)).toEqual(["running", "paused"]);
  });

  it("resets a timer to its full duration, stopped", () => {
    const timers = run([start(0), { type: "reset", stepIndex: 0 }]);

    expect(timers[0]).toMatchObject({ status: "paused", endsAt: null, remainingMs: TEN_MIN });
  });

  it("dismiss removes the timer", () => {
    expect(run([start(0), start(1), { type: "dismiss", stepIndex: 0 }]).map((t) => t.stepIndex)).toEqual([1]);
  });

  it("tick marks a timer done once now reaches endsAt, and not before", () => {
    const before = run([start(0), { type: "tick", now: T0 + TEN_MIN - 1 }]);
    expect(before[0].status).toBe("running");

    const after = run([{ type: "tick", now: T0 + TEN_MIN }], before);
    expect(after[0]).toMatchObject({ status: "done", endsAt: null, remainingMs: 0 });
    expect(timeLeftMs(after[0], T0 + TEN_MIN)).toBe(0);
  });

  it("tick returns the same array when no timer ended", () => {
    const timers = run([start(0)]);

    expect(cookTimersReducer(timers, { type: "tick", now: T0 + 1 })).toBe(timers);
  });

  it("tick leaves paused timers alone", () => {
    const timers = run([start(0), { type: "pause", stepIndex: 0, now: T0 }, { type: "tick", now: T0 + 2 * TEN_MIN }]);

    expect(timers[0].status).toBe("paused");
  });

  it("+1 min restarts a finished timer for one minute", () => {
    const timers = run([start(0), { type: "tick", now: T0 + TEN_MIN }, { type: "addMinute", stepIndex: 0, now: T0 + TEN_MIN + 5_000 }]);

    expect(timers[0]).toMatchObject({ status: "running", endsAt: T0 + TEN_MIN + 65_000 });
  });

  const ignored: [string, CookTimerAction[]][] = [
    ["pausing a paused timer", [{ type: "pause", stepIndex: 0, now: T0 }, { type: "pause", stepIndex: 0, now: T0 + 1 }]],
    ["resuming a running timer", [{ type: "resume", stepIndex: 0, now: T0 + 1 }]],
    ["+1 min on a running timer", [{ type: "addMinute", stepIndex: 0, now: T0 + 1 }]],
    ["an action for a step without a timer", [{ type: "pause", stepIndex: 5, now: T0 + 1 }]],
  ];

  it.each(ignored)("ignores %s", (_label, actions) => {
    const before = run([start(0), ...actions.slice(0, -1)]);

    expect(run(actions.slice(-1), before)).toEqual(before);
  });
});

describe("restoreTimers", () => {
  const saved = (timers: unknown) => JSON.stringify(timers);

  it("restores saved timers and marks the ones that ended meanwhile as done", () => {
    const timers = run([start(0, 60_000), start(1, TEN_MIN), { type: "pause", stepIndex: 1, now: T0 }]);

    const restored = restoreTimers(saved(timers), STEP_COUNT, T0 + 2 * 60_000);

    expect(restored.map((t) => [t.stepIndex, t.status])).toEqual([
      [0, "done"],
      [1, "paused"],
    ]);
  });

  it("keeps a still-running timer running with its original end time", () => {
    const restored = restoreTimers(saved(run([start(0)])), STEP_COUNT, T0 + 60_000);

    expect(restored[0]).toMatchObject({ status: "running", endsAt: T0 + TEN_MIN });
  });

  it.each([
    ["nothing saved", null],
    ["broken JSON", "{not json"],
    ["not a list", saved({ stepIndex: 0 })],
  ])("returns no timers for %s", (_label, value) => {
    expect(restoreTimers(value, STEP_COUNT, T0)).toEqual([]);
  });

  it("drops entries that aren't timers", () => {
    const [valid] = run([start(0)]);
    const entries = [valid, null, "timer", { ...valid, stepIndex: 1.5 }, { ...valid, status: "idle" }, { ...valid, label: 3 }];

    expect(restoreTimers(saved(entries), STEP_COUNT, T0)).toEqual([valid]);
  });

  it("drops timers for steps the recipe no longer has", () => {
    const timers = run([start(0), start(STEP_COUNT - 1), start(STEP_COUNT)]);
    const negative = { ...timers[0], stepIndex: -1 };

    const restored = restoreTimers(saved([...timers, negative]), STEP_COUNT, T0);

    expect(restored.map((t) => t.stepIndex)).toEqual([0, STEP_COUNT - 1]);
  });
});

describe("confirmStopTimers", () => {
  const twoRunningOnePaused = run([start(0), start(1), start(2), { type: "pause", stepIndex: 2, now: T0 }]);
  const oneDone = run([start(0, 60_000), { type: "tick", now: T0 + 60_000 }]);

  it.each([
    ["no timers", []],
    ["only finished timers", oneDone],
  ])("closes without asking for %s", (_label, timers) => {
    const confirm = vi.fn();

    expect(confirmStopTimers(timers, confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([
    ["one unfinished timer", run([start(0)]), "Stop 1 timer?"],
    ["running and paused timers, not finished ones", [...twoRunningOnePaused, ...oneDone], "Stop 3 timers?"],
  ])("asks about %s and follows the answer", (_label, timers, question) => {
    const confirm = vi.fn();

    for (const answer of [true, false]) {
      confirm.mockReturnValueOnce(answer);
      expect(confirmStopTimers(timers, confirm)).toBe(answer);
    }
    expect(confirm).toHaveBeenCalledWith(question);
  });
});

describe("loadTimers and saveTimers", () => {
  const fakeStorage = () => {
    const items = new Map<string, string>();
    return {
      items,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    };
  };
  const fail = () => {
    throw new Error("storage full");
  };
  const broken = { getItem: fail, setItem: fail, removeItem: fail };

  it("saves timers per recipe and loads them back", () => {
    const store = fakeStorage();
    const timers = run([start(0)]);

    saveTimers(() => store, "r1", timers);

    expect([...store.items.keys()]).toEqual(["cook-timers:r1"]);
    expect(loadTimers(() => store, "r1", STEP_COUNT, T0)).toEqual(timers);
    expect(loadTimers(() => store, "r2", STEP_COUNT, T0)).toEqual([]);
  });

  it("removes the entry when there are no timers left", () => {
    const store = fakeStorage();
    saveTimers(() => store, "r1", run([start(0)]));

    saveTimers(() => store, "r1", []);

    expect(store.items.size).toBe(0);
  });

  it.each([
    ["using it throws", () => broken],
    ["reaching it throws (blocked or missing)", fail],
  ])("keeps working when %s", (_label, storage) => {
    expect(loadTimers(storage, "r1", STEP_COUNT, T0)).toEqual([]);
    expect(() => saveTimers(storage, "r1", run([start(0)]))).not.toThrow();
    expect(() => saveTimers(storage, "r1", [])).not.toThrow();
  });
});

describe("timersStorageKey", () => {
  it("is per recipe", () => {
    expect(timersStorageKey("r1")).toBe("cook-timers:r1");
  });
});
