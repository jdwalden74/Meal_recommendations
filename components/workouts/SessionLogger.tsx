"use client";
import { useEffect, useState } from "react";
import type { SessionExercise, WorkoutSet } from "@/lib/interfaces";
import { nextSet, withSets } from "@/lib/workouts/sessionSets";
import { createSaver, retryWhenVisible } from "@/lib/workouts/saveQueue";
import { putExercises } from "@/lib/workouts/sessionApi";
import { SetRow } from "@/components/workouts/SetRow";

interface SessionLoggerProps {
  sessionId: string;
  name: string;
  initialExercises: SessionExercise[];
  lastSets: WorkoutSet[][]; // per exercise, in order: last time's completed sets
}

interface SessionViewProps {
  name: string;
  exercises: SessionExercise[];
  lastSets: WorkoutSet[][];
  unsaved: boolean;
  onChange: (exerciseIndex: number, sets: WorkoutSet[]) => void;
}

/** The live logging screen (design §5.3): every change is saved; a failed save is retried. */
export function SessionLogger({ sessionId, name, initialExercises, lastSets }: SessionLoggerProps) {
  const [exercises, setExercises] = useState(initialExercises);
  const [unsaved, setUnsaved] = useState(false);
  const [save] = useState(() =>
    createSaver((sets: SessionExercise[]) => putExercises(sessionId, sets), (saved) => setUnsaved(!saved))
  );

  useEffect(() => {
    if (unsaved) return retryWhenVisible(document, () => save(exercises));
  }, [unsaved, exercises, save]);

  function change(exerciseIndex: number, sets: WorkoutSet[]) {
    const next = withSets(exercises, exerciseIndex, sets);
    setExercises(next);
    save(next);
  }

  return <SessionView name={name} exercises={exercises} lastSets={lastSets} unsaved={unsaved} onChange={change} />;
}

export function SessionView({ name, exercises, lastSets, unsaved, onChange }: SessionViewProps) {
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

        {exercises.map((exercise, exerciseIndex) => (
          <section
            key={`${exercise.exerciseSlug}-${exerciseIndex}`}
            className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-100 dark:border-slate-800"
          >
            <h2 className="font-semibold text-slate-900 dark:text-white mb-2">{exercise.exerciseName}</h2>
            <ol className="space-y-3">
              {exercise.sets.map((set, setIndex) => (
                <SetRow
                  // Sets have no id; inputs are controlled, so a removed set can't leave a stale value behind.
                  key={setIndex}
                  set={set}
                  number={setIndex + 1}
                  last={lastSets[exerciseIndex]?.[setIndex]}
                  onChange={(changed) =>
                    onChange(exerciseIndex, exercise.sets.map((current, i) => (i === setIndex ? changed : current)))
                  }
                  onRemove={() => onChange(exerciseIndex, exercise.sets.filter((_, i) => i !== setIndex))}
                />
              ))}
            </ol>
            <button
              onClick={() => onChange(exerciseIndex, [...exercise.sets, nextSet(exercise.sets)])}
              className="mt-3 text-sm font-semibold text-emerald-600"
            >
              + Set
            </button>
          </section>
        ))}
      </div>
    </main>
  );
}
