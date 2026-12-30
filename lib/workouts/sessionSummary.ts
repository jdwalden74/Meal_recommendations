import type { SessionExercise } from "@/lib/interfaces";
import { describeWeight } from "@/lib/workouts/sessionSets";

export interface SessionSummary {
  minutes: number;
  sets: number; // ticked sets, warm-ups left out
  volumeKg: number; // weight × reps over those sets
}

const MS_PER_MINUTE = 60_000;

/** Whole minutes from start to finish. */
export function sessionMinutes(startedAt: Date, finishedAt: Date): number {
  return Math.round((finishedAt.getTime() - startedAt.getTime()) / MS_PER_MINUTE);
}

/** The finish card's numbers (design §5.3): duration, completed working sets and their volume. */
export function sessionSummary(exercises: SessionExercise[], startedAt: Date, finishedAt: Date): SessionSummary {
  const sets = exercises.flatMap((exercise) => exercise.sets).filter((set) => set.completed && !set.isWarmup);
  return {
    minutes: sessionMinutes(startedAt, finishedAt),
    sets: sets.length,
    volumeKg: sets.reduce((total, set) => total + (set.weightKg ?? 0) * (set.reps ?? 0), 0),
  };
}

/** The summary as one line, e.g. "52 min · 12 sets · 5000 lb lifted". */
export function describeSummary({ minutes, sets, volumeKg }: SessionSummary): string {
  return `${minutes} min · ${sets} ${sets === 1 ? "set" : "sets"} · ${describeWeight(volumeKg)} lifted`;
}
