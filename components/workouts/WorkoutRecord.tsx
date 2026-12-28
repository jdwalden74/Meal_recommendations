import Link from "next/link";
import type { WorkoutSession } from "@/lib/interfaces";
import { describeDate } from "@/lib/workouts/history";
import { describeSet } from "@/lib/workouts/sessionSets";
import { describeSummary, sessionSummary } from "@/lib/workouts/sessionSummary";

/** A finished workout, read-only (design §5.4): what was done, set by set. Unticked sets are left out. */
export function WorkoutRecord({ workout }: { workout: WorkoutSession & { finishedAt: Date } }) {
  const summary = sessionSummary(workout.exercises, workout.startedAt, workout.finishedAt);
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-4">
        <Link href="/workouts/history" className="text-sm font-semibold text-emerald-600">
          ← History
        </Link>
        <div>
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{workout.name}</h1>
            <Link href={`/workouts/session/${workout._id}?edit=1`} className="text-sm font-semibold text-emerald-600">
              Edit
            </Link>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {describeDate(workout.date)} · {describeSummary(summary)}
          </p>
        </div>
        {workout.exercises.map((exercise, index) => {
          const done = exercise.sets.filter((set) => set.completed);
          return (
            <section key={index} className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-100 dark:border-slate-800">
              <h2 className="font-semibold text-slate-900 dark:text-white">
                <Link href={`/workouts/exercise/${exercise.exerciseSlug}`}>{exercise.exerciseName}</Link>
              </h2>
              {done.length === 0 ? (
                <p className="text-sm text-slate-500">Not done</p>
              ) : (
                <ol className="text-sm text-slate-600 dark:text-slate-300">
                  {done.map((set, number) => (
                    <li key={number}>
                      {describeSet(set)}
                      {set.isWarmup && " (warm-up)"}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}
