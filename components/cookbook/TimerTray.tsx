"use client";
import type { Dispatch } from "react";
import { Pause, Play, RotateCcw, X } from "lucide-react";
import { type CookTimer, type CookTimerAction, timeLeftMs } from "@/lib/cookTimers";
import { formatTimer } from "@/lib/recipeSteps";
import { cn } from "@/lib/utils";

interface TimerTrayProps {
  timers: CookTimer[];
  now: number;
  dispatch: Dispatch<CookTimerAction>;
  onJumpToStep: (stepIndex: number) => void;
}

/** Every timer in cook mode, plus a banner for the first one that has finished. */
export function TimerTray({ timers, now, dispatch, onJumpToStep }: TimerTrayProps) {
  const finished = timers.find((t) => t.status === "done");

  return (
    <div className="px-4 flex flex-col gap-2">
      <div aria-live="polite">
        {finished && (
          <div className="flex items-center gap-2 rounded-xl bg-amber-100 dark:bg-amber-900/40 px-4 py-3">
            <p className="flex-1 text-sm font-semibold text-amber-900 dark:text-amber-200">{finished.label} is done</p>
            <button
              onClick={() => dispatch({ type: "addMinute", stepIndex: finished.stepIndex, now: Date.now() })}
              className="px-3 py-2 rounded-lg text-sm font-medium bg-white/70 dark:bg-slate-900/60 text-amber-900 dark:text-amber-200"
            >
              +1 min
            </button>
            <button
              onClick={() => dispatch({ type: "dismiss", stepIndex: finished.stepIndex })}
              className="px-3 py-2 rounded-lg text-sm font-medium bg-amber-500 text-white"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {timers.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {timers.map((timer) => (
            <li
              key={timer.stepIndex}
              className={cn(
                "flex items-center gap-1 rounded-full border pl-3 pr-1 py-1 text-sm",
                timer.status === "done"
                  ? "border-amber-400 bg-amber-50 dark:bg-amber-900/30 motion-safe:animate-pulse"
                  : "border-slate-200 dark:border-slate-700"
              )}
            >
              <button onClick={() => onJumpToStep(timer.stepIndex)} className="text-slate-700 dark:text-slate-200">
                {timer.label}{" "}
                <span className="font-mono tabular-nums">
                  {formatTimer(Math.ceil(timeLeftMs(timer, now) / 1000))}
                </span>
              </button>
              {timer.status !== "done" && (
                <button
                  onClick={() =>
                    dispatch({
                      type: timer.status === "running" ? "pause" : "resume",
                      stepIndex: timer.stepIndex,
                      now: Date.now(),
                    })
                  }
                  className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  aria-label={`${timer.status === "running" ? "Pause" : "Resume"} ${timer.label}`}
                >
                  {timer.status === "running" ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
              )}
              <button
                onClick={() => dispatch({ type: "reset", stepIndex: timer.stepIndex })}
                className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                aria-label={`Reset ${timer.label}`}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                onClick={() => dispatch({ type: "dismiss", stepIndex: timer.stepIndex })}
                className="p-2 text-slate-400 hover:text-red-400"
                aria-label={`Remove ${timer.label}`}
              >
                <X className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
