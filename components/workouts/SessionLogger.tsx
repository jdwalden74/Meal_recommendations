"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { clsx } from "clsx";
import type { SessionExercise, WorkoutSet } from "@/lib/interfaces";
import {
  displayWeight,
  nextSet,
  stepReps,
  stepWeight,
  toggleSet,
  unitOf,
  withSets,
  withWeight,
} from "@/lib/workouts/sessionSets";

interface SessionLoggerProps {
  sessionId: string;
  name: string;
  initialExercises: SessionExercise[];
  lastSets: WorkoutSet[][]; // per exercise, in order: last time's completed sets
}

const stepperClass = "p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800";
const numberClass =
  "w-14 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 text-slate-900 dark:text-white";

function describeSet(set: WorkoutSet | undefined): string {
  if (!set) return "–";
  const weight = displayWeight(set);
  return weight === undefined ? `${set.reps ?? 0} reps` : `${weight} ${unitOf(set)} × ${set.reps ?? 0}`;
}

/** The live logging screen (design §5.3): every change is saved; a failed save is retried. */
export function SessionLogger({ sessionId, name, initialExercises, lastSets }: SessionLoggerProps) {
  const [exercises, setExercises] = useState(initialExercises);
  const [unsaved, setUnsaved] = useState(false);
  const latest = useRef(initialExercises);
  const saving = useRef(false);
  const pending = useRef(false);

  // One save at a time, always of the latest sets, so an older save can never land after a newer one.
  async function save() {
    if (saving.current) {
      pending.current = true;
      return;
    }
    saving.current = true;
    let saved = false;
    do {
      pending.current = false;
      const res = await fetch(`/api/workouts/sessions/${sessionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exercises: latest.current }),
      }).catch(() => null);
      saved = res?.ok ?? false;
    } while (pending.current);
    saving.current = false;
    setUnsaved(!saved);
  }

  // Retry when the phone comes back to the tab (e.g. after the screen locked in a dead spot).
  useEffect(() => {
    if (!unsaved) return;
    const retry = () => {
      if (document.visibilityState === "visible") save();
    };
    document.addEventListener("visibilitychange", retry);
    return () => document.removeEventListener("visibilitychange", retry);
  });

  function change(exerciseIndex: number, sets: WorkoutSet[]) {
    const next = withSets(exercises, exerciseIndex, sets);
    latest.current = next;
    setExercises(next);
    save();
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{name}</h1>
          {unsaved && (
            <span role="status" className="text-xs font-semibold text-amber-700 bg-amber-100 px-2 py-1 rounded-full">
              Not saved, retrying
            </span>
          )}
        </div>

        {exercises.map((exercise, exerciseIndex) => {
          const update = (setIndex: number, set: WorkoutSet) =>
            change(exerciseIndex, exercise.sets.map((current, i) => (i === setIndex ? set : current)));
          return (
            <section
              key={`${exercise.exerciseSlug}-${exerciseIndex}`}
              className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-100 dark:border-slate-800"
            >
              <h2 className="font-semibold text-slate-900 dark:text-white mb-2">{exercise.exerciseName}</h2>
              <ol className="space-y-3">
                {exercise.sets.map((set, setIndex) => (
                  <li key={setIndex} className={clsx(set.completed && "opacity-60")}>
                    <p className="text-xs text-slate-500">
                      Set {setIndex + 1} · last {describeSet(lastSets[exerciseIndex]?.[setIndex])}
                    </p>
                    <div className="flex items-center gap-1 mt-1">
                      <button onClick={() => update(setIndex, stepWeight(set, -1))} aria-label="Less weight" className={stepperClass}>
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        inputMode="decimal"
                        aria-label={`Set ${setIndex + 1} weight`}
                        value={displayWeight(set) ?? ""}
                        onChange={(e) =>
                          update(setIndex, withWeight(set, e.target.value === "" ? undefined : e.target.valueAsNumber))
                        }
                        className={numberClass}
                      />
                      <button onClick={() => update(setIndex, stepWeight(set, 1))} aria-label="More weight" className={stepperClass}>
                        <Plus className="w-4 h-4" />
                      </button>
                      <span className="text-xs text-slate-500 w-5">{unitOf(set)}</span>
                      <button onClick={() => update(setIndex, stepReps(set, -1))} aria-label="Fewer reps" className={stepperClass}>
                        <Minus className="w-4 h-4" />
                      </button>
                      <span aria-label={`Set ${setIndex + 1} reps`} className="w-8 text-center text-slate-900 dark:text-white">
                        {set.reps ?? 0}
                      </span>
                      <button onClick={() => update(setIndex, stepReps(set, 1))} aria-label="More reps" className={stepperClass}>
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => update(setIndex, toggleSet(set, new Date()))}
                        aria-label={set.completed ? "Untick set" : "Complete set"}
                        aria-pressed={set.completed}
                        className={clsx(
                          "ml-auto p-2 rounded-lg",
                          set.completed ? "bg-emerald-500 text-white" : "bg-slate-100 dark:bg-slate-800"
                        )}
                      >
                        <Check className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => change(exerciseIndex, exercise.sets.filter((_, i) => i !== setIndex))}
                        aria-label="Remove set"
                        className="p-2 text-slate-400"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
              <button
                onClick={() => change(exerciseIndex, [...exercise.sets, nextSet(exercise.sets)])}
                className="mt-3 text-sm font-semibold text-emerald-600"
              >
                + Set
              </button>
            </section>
          );
        })}
      </div>
    </main>
  );
}
