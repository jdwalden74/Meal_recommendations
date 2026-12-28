"use client";
import { useEffect, useRef, useState } from "react";
import type { Exercise, SessionExercise, WorkoutSet } from "@/lib/interfaces";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { nextSet, withExercise, withSets, withoutExercise } from "@/lib/workouts/sessionSets";
import { createSaver, retryWhenVisible } from "@/lib/workouts/saveQueue";
import { fetchLastSets, finishSession, putExercises } from "@/lib/workouts/sessionApi";
import { MAX_SESSION_EXERCISES } from "@/lib/validation";
import { type SessionSummary, describeSummary, sessionSummary } from "@/lib/workouts/sessionSummary";
import { restEndsAt, restSecondsLeft } from "@/lib/workouts/restTimer";
import { SetRow } from "@/components/workouts/SetRow";
import { RestBar } from "@/components/workouts/RestBar";
import { useTimerAlarm } from "@/hooks/useTimerAlarm";
import { useWakeLock } from "@/hooks/useWakeLock";
import { ExerciseSearchSheet } from "@/components/workouts/ExerciseSearchSheet";

type FinishStatus = "idle" | "finishing" | "failed";
const TICK_MS = 1_000;
type LastSets = Record<string, WorkoutSet[]>; // by exercise slug: last time's completed sets

interface SessionLoggerProps {
  sessionId: string;
  name: string;
  startedAt: Date;
  initialExercises: SessionExercise[];
  initialLastSets: LastSets;
  editing?: boolean; // a finished session reopened from history: no rest timer, "Done editing" instead of finish
}

interface SessionViewProps {
  name: string;
  exercises: SessionExercise[];
  lastSets: LastSets;
  unsaved: boolean;
  finishStatus: FinishStatus;
  editing: boolean;
  onChange: (exerciseIndex: number, sets: WorkoutSet[]) => void;
  onRemoveExercise: (exerciseIndex: number) => void;
  onAddExercise: () => void;
  onFinish: () => void;
}

/**
 * The live logging screen (design §5.3): every change is saved; a failed save is retried. Also edits a
 * finished session (design §5.4).
 */
export function SessionLogger({ sessionId, name, startedAt, initialExercises, initialLastSets, editing = false }: SessionLoggerProps) {
  const [exercises, setExercises] = useState(initialExercises);
  const [unsaved, setUnsaved] = useState(false);
  const [save] = useState(() =>
    createSaver((sets: SessionExercise[]) => putExercises(sessionId, sets), (saved) => setUnsaved(!saved))
  );
  const [finishStatus, setFinishStatus] = useState<FinishStatus>("idle");
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [searching, setSearching] = useState(false);
  const [lastSets, setLastSets] = useState(initialLastSets);
  const adding = useRef(false);
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);
  const unlockSound = useTimerAlarm(restEnd !== null && restSecondsLeft(restEnd, now) === 0);
  useWakeLock();
  const router = useRouter();

  useEffect(() => {
    if (unsaved) return retryWhenVisible(document, () => save(exercises));
  }, [unsaved, exercises, save]);

  useEffect(() => {
    if (restEnd === null) return;
    const interval = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(interval);
  }, [restEnd]);

  function update(next: SessionExercise[]) {
    setExercises(next);
    save(next);
  }

  // Ticking a set starts the rest timer; the tick is a tap, so the alarm's sound is unlocked then.
  function change(exerciseIndex: number, sets: WorkoutSet[]) {
    const startedAt = Date.now();
    const endsAt = editing ? null : restEndsAt(exercises[exerciseIndex], sets, startedAt);
    if (endsAt !== null) {
      unlockSound();
      setRestEnd(endsAt);
      setNow(startedAt);
    }
    update(withSets(exercises, exerciseIndex, sets));
  }

  function removeExercise(index: number) {
    const { exerciseName, sets } = exercises[index];
    if (sets.some((set) => set.completed) && !confirm(`Remove ${exerciseName} and its done sets?`)) return;
    update(withoutExercise(exercises, index));
  }

  // While the pick's last sets load, the library sheet stays open and ignores further picks and
  // closing, so nothing can change the exercises this add builds on.
  async function addExercise(exercise: Exercise) {
    if (adding.current) return;
    adding.current = true;
    const last = await fetchLastSets(exercise.slug);
    setLastSets({ ...lastSets, [exercise.slug]: last });
    update(withExercise(exercises, exercise, last));
    setSearching(false);
    adding.current = false;
  }

  // Saves the latest sets first, so a save that was still failing isn't lost when the session closes.
  async function finish() {
    setFinishStatus("finishing");
    const finished = await putExercises(sessionId, exercises)
      .then((saved) => saved && finishSession(sessionId))
      .catch(() => false);
    if (!finished) return setFinishStatus("failed");
    setRestEnd(null);
    setSummary(sessionSummary(exercises, startedAt, new Date()));
  }

  // Saves the latest sets, then goes back to the read-only session. Replace, not push: Back must not
  // reopen the editor with its cached, pre-edit sets, which a tap would save over the edit.
  async function doneEditing() {
    setFinishStatus("finishing");
    const saved = await putExercises(sessionId, exercises).catch(() => false);
    if (!saved) return setFinishStatus("failed");
    router.replace(`/workouts/session/${sessionId}`);
  }

  if (summary) return <FinishCard name={name} summary={summary} />;
  return (
    <>
      <SessionView
        name={name}
        exercises={exercises}
        lastSets={lastSets}
        unsaved={unsaved}
        finishStatus={finishStatus}
        editing={editing}
        onChange={change}
        onRemoveExercise={removeExercise}
        onAddExercise={() => setSearching(true)}
        onFinish={editing ? doneEditing : finish}
      />
      {restEnd !== null && <RestBar secondsLeft={restSecondsLeft(restEnd, now)} onDismiss={() => setRestEnd(null)} />}
      {searching && (
        <ExerciseSearchSheet
          onClose={() => adding.current || setSearching(false)}
          onPick={addExercise}
        />
      )}
    </>
  );
}

export function FinishCard({ name, summary }: { name: string; summary: SessionSummary }) {
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl">
        <section className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-100 dark:border-slate-800 text-center space-y-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{name} done</h1>
          <p className="text-slate-600 dark:text-slate-300">
            {describeSummary(summary)}
          </p>
          <Link href="/workouts" className="inline-block mt-2 text-sm font-semibold text-emerald-600">
            Back to workouts
          </Link>
        </section>
      </div>
    </main>
  );
}

export function SessionView({
  name,
  exercises,
  lastSets,
  unsaved,
  finishStatus,
  editing,
  onChange,
  onRemoveExercise,
  onAddExercise,
  onFinish,
}: SessionViewProps) {
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 pt-6 pb-24 max-w-2xl space-y-4">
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
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-semibold text-slate-900 dark:text-white">{exercise.exerciseName}</h2>
              <button
                onClick={() => onRemoveExercise(exerciseIndex)}
                aria-label={`Remove ${exercise.exerciseName}`}
                className="p-1.5 text-slate-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-3">
              {exercise.sets.map((set, setIndex) => (
                <SetRow
                  // Sets have no id; inputs are controlled, so a removed set can't leave a stale value behind.
                  key={setIndex}
                  set={set}
                  number={setIndex + 1}
                  last={lastSets[exercise.exerciseSlug]?.[setIndex]}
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

        {exercises.length < MAX_SESSION_EXERCISES && (
          <button
            onClick={onAddExercise}
            className="w-full flex items-center justify-center gap-2 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl py-3 text-slate-600 dark:text-slate-300"
          >
            <Plus className="w-4 h-4" />
            Add exercise
          </button>
        )}

        <button
          onClick={onFinish}
          disabled={finishStatus === "finishing"}
          className="w-full bg-emerald-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl"
        >
          {editing ? "Done editing" : "Finish workout"}
        </button>
        {finishStatus === "failed" && (
          <p role="alert" className="text-sm text-center text-red-600">
            Couldn&apos;t {editing ? "save your changes" : "finish the workout"}. Check your connection and try again.
          </p>
        )}
      </div>
    </main>
  );
}
