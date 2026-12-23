import { useEffect, useReducer, useState } from "react";
import { type CookTimerAction, cookTimersReducer, restoreTimers, timersStorageKey } from "@/lib/cookTimers";

const TICK_MS = 1_000;

// localStorage can throw (private mode, storage full); timers then just aren't kept across reloads.
function readSaved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSaved(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // See readSaved.
  }
}

/** A recipe's cook-mode timers, ticking every second and saved so they survive a reload. */
export function useCookTimers(recipeId: string, stepCount: number) {
  const key = timersStorageKey(recipeId);
  const [timers, dispatch] = useReducer(cookTimersReducer, key, (k) =>
    restoreTimers(readSaved(k), stepCount, Date.now())
  );
  const [now, setNow] = useState(Date.now);

  // Move `now` to the action's time too, so a just-started timer never shows more than its length.
  function act(action: CookTimerAction) {
    if ("now" in action) setNow(action.now);
    dispatch(action);
  }

  useEffect(() => writeSaved(key, timers.length > 0 ? JSON.stringify(timers) : null), [key, timers]);

  useEffect(() => {
    const interval = setInterval(() => {
      const tickAt = Date.now();
      setNow(tickAt);
      dispatch({ type: "tick", now: tickAt });
    }, TICK_MS);
    return () => clearInterval(interval);
  }, []);

  return { timers, now, dispatch: act, clearSaved: () => writeSaved(key, null) };
}
