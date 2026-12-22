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
    case "tick":
      return timers.map((t) =>
        t.status === "running" && t.endsAt !== null && t.endsAt <= action.now ? { ...t, status: "done", endsAt: null, remainingMs: 0 } : t
      );
    default:
      return timers.map((t) => (t.stepIndex === action.stepIndex ? updateTimer(t, action) : t));
  }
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

/** Timers saved by an earlier visit; anything unreadable is dropped, and timers that ended meanwhile are done. */
export function restoreTimers(saved: string | null, now: number): CookTimer[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return cookTimersReducer(parsed.filter(isCookTimer), { type: "tick", now });
}
