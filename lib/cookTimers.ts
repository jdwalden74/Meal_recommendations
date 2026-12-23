// Cook-mode timers. Each running timer stores its absolute end time (`endsAt`) rather than counting
// down, because browsers slow or pause intervals in background tabs and on locked phones: the time
// left is always `endsAt - now`, which stays right whenever the page wakes up again.

export type CookTimerStatus = "running" | "paused" | "done";

export interface CookTimer {
  stepIndex: number; // one timer per step; also how the tray jumps back to its step
  label: string;
  durationMs: number;
  endsAt: number | null; // epoch ms while running
  remainingMs: number; // time left while paused
  status: CookTimerStatus;
}

export type CookTimerAction =
  | { type: "start"; stepIndex: number; label: string; durationMs: number; now: number }
  | { type: "pause" | "resume" | "addMinute"; stepIndex: number; now: number }
  | { type: "reset" | "dismiss"; stepIndex: number }
  | { type: "tick"; now: number };

const ONE_MINUTE_MS = 60_000;

function running(timer: CookTimer, remainingMs: number, now: number): CookTimer {
  return { ...timer, status: "running", endsAt: now + remainingMs, remainingMs };
}

export function timeLeftMs(timer: CookTimer, now: number): number {
  if (timer.status === "running" && timer.endsAt !== null) return Math.max(0, timer.endsAt - now);
  return timer.status === "paused" ? timer.remainingMs : 0;
}

function updateTimer(timer: CookTimer, action: CookTimerAction): CookTimer {
  switch (action.type) {
    case "pause":
      if (timer.status !== "running") return timer;
      return { ...timer, status: "paused", endsAt: null, remainingMs: timeLeftMs(timer, action.now) };
    case "resume":
      return timer.status === "paused" ? running(timer, timer.remainingMs, action.now) : timer;
    case "reset":
      return { ...timer, status: "paused", endsAt: null, remainingMs: timer.durationMs };
    case "addMinute": // "+1 min" on a finished timer
      return timer.status === "done" ? running(timer, ONE_MINUTE_MS, action.now) : timer;
    default:
      return timer;
  }
}

export function cookTimersReducer(timers: CookTimer[], action: CookTimerAction): CookTimer[] {
  switch (action.type) {
    case "start": {
      const { stepIndex, label, durationMs, now } = action;
      const timer: CookTimer = { stepIndex, label, durationMs, status: "running", endsAt: now + durationMs, remainingMs: durationMs };
      return [...timers.filter((t) => t.stepIndex !== stepIndex), timer];
    }
    case "dismiss":
      return timers.filter((t) => t.stepIndex !== action.stepIndex);
    case "tick": {
      const hasEnded = (t: CookTimer) => t.status === "running" && t.endsAt !== null && t.endsAt <= action.now;
      // Same array when nothing ended, so a once-a-second tick doesn't trigger re-renders or saves.
      if (!timers.some(hasEnded)) return timers;
      return timers.map((t) => (hasEnded(t) ? { ...t, status: "done", endsAt: null, remainingMs: 0 } : t));
    }
    default:
      return timers.map((t) => (t.stepIndex === action.stepIndex ? updateTimer(t, action) : t));
  }
}

/**
 * Whether cook mode may close: yes when no timer is left counting down or paused, otherwise what
 * the user answers to `confirm`.
 */
export function confirmStopTimers(timers: CookTimer[], confirm: (question: string) => boolean): boolean {
  const unfinished = timers.filter((t) => t.status !== "done").length;
  return unfinished === 0 || confirm(`Stop ${unfinished} timer${unfinished === 1 ? "" : "s"}?`);
}

export const timersStorageKey = (recipeId: string) => `cook-timers:${recipeId}`;

function isCookTimer(value: unknown): value is CookTimer {
  if (typeof value !== "object" || value === null) return false;
  const t = value as Record<string, unknown>;
  return (
    Number.isInteger(t.stepIndex) &&
    typeof t.label === "string" &&
    typeof t.durationMs === "number" &&
    (t.endsAt === null || typeof t.endsAt === "number") &&
    typeof t.remainingMs === "number" &&
    (t.status === "running" || t.status === "paused" || t.status === "done")
  );
}

/**
 * Timers saved by an earlier visit. Anything unreadable, or for a step the recipe no longer has (it was
 * edited since), is dropped; timers that ended meanwhile come back as done.
 */
export function restoreTimers(saved: string | null, stepCount: number, now: number): CookTimer[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const timers = parsed.filter((t) => isCookTimer(t) && t.stepIndex >= 0 && t.stepIndex < stepCount);
  return cookTimersReducer(timers, { type: "tick", now });
}

type TimerStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Storage is passed as a getter because even reaching it can throw (none on the server, blocked site
// data), as can using it (private mode, storage full): timers then just aren't kept.

/** The recipe's timers saved by an earlier visit (see restoreTimers). */
export function loadTimers(storage: () => TimerStorage, recipeId: string, stepCount: number, now: number): CookTimer[] {
  try {
    return restoreTimers(storage().getItem(timersStorageKey(recipeId)), stepCount, now);
  } catch {
    return [];
  }
}

/** Saves the recipe's timers; saving none removes the entry. */
export function saveTimers(storage: () => TimerStorage, recipeId: string, timers: CookTimer[]) {
  const key = timersStorageKey(recipeId);
  try {
    if (timers.length === 0) storage().removeItem(key);
    else storage().setItem(key, JSON.stringify(timers));
  } catch {
    // See above.
  }
}
