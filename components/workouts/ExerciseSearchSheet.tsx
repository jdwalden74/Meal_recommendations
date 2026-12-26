"use client";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { clsx } from "clsx";
import type { Exercise, MuscleGroup } from "@/lib/interfaces";
import { MUSCLE_GROUP_NAMES } from "@/lib/validation";

interface ExerciseSearchSheetProps {
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}

/** The exercise library: name search plus muscle chips, your own exercises first (design §5.6). */
export function ExerciseSearchSheet({ onPick, onClose }: ExerciseSearchSheetProps) {
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [results, setResults] = useState<Exercise[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Aborting the previous search keeps a slow, older response from replacing a newer one.
    const controller = new AbortController();
    const params = new URLSearchParams({ q, muscle: muscle ?? "" });
    fetch(`/api/workouts/exercises?${params}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((exercises: Exercise[]) => {
        setResults(exercises);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [q, muscle]);

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-slate-950 flex flex-col">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <Search className="w-5 h-5 text-slate-400" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search exercises"
          aria-label="Search exercises"
          className="flex-1 bg-transparent outline-none text-slate-900 dark:text-white"
        />
        <button onClick={onClose} aria-label="Close" className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800">
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex gap-2 overflow-x-auto px-4 py-2">
        {MUSCLE_GROUP_NAMES.map((group) => (
          <button
            key={group}
            onClick={() => setMuscle(muscle === group ? null : group)}
            aria-pressed={muscle === group}
            className={clsx(
              "shrink-0 px-3 py-1 rounded-full text-sm capitalize border",
              muscle === group
                ? "bg-emerald-500 border-emerald-500 text-white"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            )}
          >
            {group}
          </button>
        ))}
      </div>
      {failed && <p className="px-4 py-2 text-sm text-red-600">Couldn&apos;t load exercises. Check your connection.</p>}
      <ul className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
        {results.map((exercise) => (
          <li key={exercise.slug}>
            <button onClick={() => onPick(exercise)} className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-900">
              <span className="block text-slate-900 dark:text-white">{exercise.name}</span>
              <span className="text-xs text-slate-500 capitalize">
                {[...exercise.primaryMuscles, exercise.equipment].filter(Boolean).join(" · ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
