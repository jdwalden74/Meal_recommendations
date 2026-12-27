"use client";
import { useEffect, useState } from "react";
import type { SessionExercise, WorkoutSet } from "@/lib/interfaces";
import Link from "next/link";
import { DEFAULT_WEIGHT_UNIT, nextSet, withSets } from "@/lib/workouts/sessionSets";
import { createSaver, retryWhenVisible } from "@/lib/workouts/saveQueue";
import { finishSession, putExercises } from "@/lib/workouts/sessionApi";
import { type SessionSummary, sessionSummary } from "@/lib/workouts/sessionSummary";
import { fromKg } from "@/lib/workouts/units";
import { SetRow } from "@/components/workouts/SetRow";

type FinishStatus = "idle" | "finishing" | "failed";

interface SessionLoggerProps {
  sessionId: string;
  name: string;
  startedAt: Date;
  initialExercises: SessionExercise[];
  lastSets: WorkoutSet[][]; // per exercise, in order: last time's completed sets
}

interface SessionViewProps {
  name: string;
  exercises: SessionExercise[];
  lastSets: WorkoutSet[][];
  unsaved: boolean;
  finishStatus: FinishStatus;
  onChange: (exerciseIndex: number, sets: WorkoutSet[]) => void;
  onFinish: () => void;
}

/** The live logging screen (design §5.3): every change is saved; a failed save is retried. */
export function SessionLogger({ sessionId, name, startedAt, initialExercises, lastSets }: SessionLoggerProps) {
  const [exercises, setExercises] = useState(initialExercises);
  const [unsaved, setUnsaved] = useState(false);
  const [save] = useState(() =>
    createSaver((sets: SessionExercise[]) => putExercises(sessionId, sets), (saved) => setUnsaved(!saved))
  );
  const [finishStatus, setFinishStatus] = useState<FinishStatus>("idle");
  const [summary, setSummary] = useState<SessionSummary | null>(null);

  useEffect(() => {
    if (unsaved) return retryWhenVisible(document, () => save(exercises));
  }, [unsaved, exercises, save]);

  function change(exerciseIndex: number, sets: WorkoutSet[]) {
    const next = withSets(exercises, exerciseIndex, sets);
    setExercises(next);
    save(next);
  }

  // Saves the latest sets first, so a save that was still failing isn't lost when the session closes.
  async function finish() {
    setFinishStatus("finishing");
    const finished = await putExercises(sessionId, exercises)
      .then((saved) => saved && finishSession(sessionId))
      .catch(() => false);
    if (!finished) return setFinishStatus("failed");
    setSummary(sessionSummary(exercises, startedAt, new Date()));
  }

  if (summary) return <FinishCard name={name} summary={summary} />;
  return (
    <SessionView
      name={name}
      exercises={exercises}
      lastSets={lastSets}
      unsaved={unsaved}
      finishStatus={finishStatus}
      onChange={change}
      onFinish={finish}
    />
  );
}

export function FinishCard({ name, summary }: { name: string; summary: SessionSummary }) {
  const volume = Math.round(fromKg(summary.volumeKg, DEFAULT_WEIGHT_UNIT));
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl">
        <section className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-100 dark:border-slate-800 text-center space-y-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{name} done</h1>
          <p className="text-slate-600 dark:text-slate-300">
            {summary.minutes} min · {summary.sets} {summary.sets === 1 ? "set" : "sets"} · {volume} {DEFAULT_WEIGHT_UNIT} lifted
          </p>
          <Link href="/workouts" className="inline-block mt-2 text-sm font-semibold text-emerald-600">
            Back to workouts
          </Link>
        </section>
      </div>
    </main>
  );
}

export function SessionView({ name, exercises, lastSets, unsaved, finishStatus, onChange, onFinish }: SessionViewProps) {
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

        <button
          onClick={onFinish}
          disabled={finishStatus === "finishing"}
          className="w-full bg-emerald-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl"
        >
          Finish workout
        </button>
        {finishStatus === "failed" && (
          <p role="alert" className="text-sm text-center text-red-600">
            Couldn&apos;t finish the workout. Check your connection and try again.
          </p>
        )}
      </div>
    </main>
  );
}
