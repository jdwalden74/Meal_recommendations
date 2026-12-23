import { useEffect, useReducer, useState } from "react";
import { type CookTimerAction, cookTimersReducer, loadTimers, saveTimers } from "@/lib/cookTimers";

const TICK_MS = 1_000;
const browserStorage = () => localStorage;

/** A recipe's cook-mode timers, ticking every second and saved so they survive a reload. */
export function useCookTimers(recipeId: string, stepCount: number) {
  const [timers, dispatch] = useReducer(cookTimersReducer, recipeId, (id) =>
    loadTimers(browserStorage, id, stepCount, Date.now())
  );
  const [now, setNow] = useState(Date.now);

  // Move `now` to the action's time too, so a just-started timer never shows more than its length.
  function act(action: CookTimerAction) {
    if ("now" in action) setNow(action.now);
    dispatch(action);
  }

  useEffect(() => saveTimers(browserStorage, recipeId, timers), [recipeId, timers]);

  useEffect(() => {
    const interval = setInterval(() => {
      const tickAt = Date.now();
      setNow(tickAt);
      dispatch({ type: "tick", now: tickAt });
    }, TICK_MS);
    return () => clearInterval(interval);
  }, []);

  return { timers, now, dispatch: act, clearSaved: () => saveTimers(browserStorage, recipeId, []) };
}
