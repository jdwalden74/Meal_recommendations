"use client";
import { useState } from "react";
import { X, ChevronLeft, ChevronRight, Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RecipeStep } from "@/lib/interfaces";
import { findDurations, formatTimer } from "@/lib/recipeSteps";
import { confirmStopTimers } from "@/lib/cookTimers";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useCookTimers } from "@/hooks/useCookTimers";
import { useTimerAlarm } from "@/hooks/useTimerAlarm";
import { TimerTray } from "./TimerTray";

const MS_PER_SECOND = 1000;

interface CookModeProps {
  recipeId: string;
  title: string;
  steps: RecipeStep[];
  onClose: () => void;
  onMarkCooked: () => void;
}

export function CookMode({ recipeId, title, steps, onClose, onMarkCooked }: CookModeProps) {
  const [stepIndex, setStepIndex] = useState(0);
  useWakeLock();
  const { timers, now, dispatch, clearSaved } = useCookTimers(recipeId, steps.length);
  const unlockSound = useTimerAlarm(timers.some((t) => t.status === "done"));

  const step = steps[stepIndex];
  // The step's own timer, else the first length its text mentions; offered until this step's timer
  // has been started (it then lives in the tray).
  const startableSeconds = timers.some((t) => t.stepIndex === stepIndex)
    ? undefined
    : (step.timerSeconds ?? findDurations(step.text)[0]);

  function startTimer(timerSeconds: number) {
    const label = step.timerLabel || `Step ${stepIndex + 1}`;
    dispatch({ type: "start", stepIndex, label, durationMs: timerSeconds * MS_PER_SECOND, now: Date.now() });
  }

  /** Leaves cook mode unless the user keeps unfinished timers going; returns whether it left. */
  function close(): boolean {
    if (!confirmStopTimers(timers, (question) => window.confirm(question))) return false;
    clearSaved();
    onClose();
    return true;
  }

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  return (
    // Any tap unlocks the alarm sound: iOS only plays audio that a tap started.
    <div onClick={unlockSound} className="fixed inset-0 z-50 bg-white dark:bg-slate-950 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate pr-4">{title}</h2>
        <button
          onClick={close}
          className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Exit cook mode"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Step counter */}
      <div className="px-6 pt-6 text-sm font-medium text-emerald-600 dark:text-emerald-400">
        Step {stepIndex + 1} of {steps.length}
      </div>

      {/* Step content: my-auto rather than justify-center, so a long step scrolls from its top */}
      <div className="flex-1 overflow-y-auto px-6 py-4 flex">
        <div className="my-auto flex flex-col gap-6">
          <p className="text-2xl leading-relaxed font-medium text-slate-900 dark:text-white">{step.text}</p>
          {startableSeconds ? (
            <button
              onClick={() => startTimer(startableSeconds)}
              className="self-start flex items-center gap-2 px-4 py-3 rounded-xl font-medium text-sm bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
            >
              <Timer className="w-4 h-4" />
              Start {formatTimer(startableSeconds)} timer
            </button>
          ) : null}
        </div>
      </div>

      <TimerTray timers={timers} now={now} dispatch={dispatch} onJumpToStep={setStepIndex} />

      {/* Progress dots */}
      <div className="flex justify-center gap-1.5 py-3">
        {steps.map((_, i) => (
          <button
            key={i}
            onClick={() => setStepIndex(i)}
            className={cn(
              "w-2 h-2 rounded-full transition-colors",
              i === stepIndex ? "bg-emerald-500" : "bg-slate-200 dark:bg-slate-700"
            )}
            aria-label={`Go to step ${i + 1}`}
          />
        ))}
      </div>

      {/* Navigation */}
      <div className="flex gap-3 px-4 pb-8 pt-2">
        <button
          onClick={() => setStepIndex((s) => s - 1)}
          disabled={isFirst}
          className={cn(
            "flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-medium text-sm transition-colors",
            isFirst
              ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed"
              : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
          )}
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </button>
        {isLast ? (
          <>
            <button
              onClick={close}
              className="flex-1 py-3 rounded-xl font-medium text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              Done!
            </button>
            <button
              onClick={() => {
                if (close()) onMarkCooked();
              }}
              className="flex-1 py-3 rounded-xl font-medium text-sm bg-emerald-500 hover:bg-emerald-600 text-white transition-colors"
            >
              Mark as cooked
            </button>
          </>
        ) : (
          <button
            onClick={() => setStepIndex((s) => s + 1)}
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-medium text-sm bg-emerald-500 hover:bg-emerald-600 text-white transition-colors"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
