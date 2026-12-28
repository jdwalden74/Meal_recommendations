import type { WorkoutSession } from "@/lib/interfaces";
import { type LiftedSet, liftedSets, maxBy, withEstimates } from "@/lib/workouts/personalRecords";

/** One session's numbers for an exercise on its progress page (design §5.5). Warm-ups and unticked sets left out. */
export interface ProgressPoint {
  sessionId: string;
  date: string;
  e1rmKg: number | null; // best estimated 1RM of the day; null with no loaded set of 12 reps or fewer
  bestSet: LiftedSet; // heaviest set, most reps breaking a tie
  volumeKg: number; // weight × reps
}

/** Each session's progress point, in the sessions' order; sessions without a working set of the exercise are left out. */
export function exerciseProgress(sessions: WorkoutSession[], exerciseSlug: string): ProgressPoint[] {
  return sessions.flatMap((session) => {
    const sets = liftedSets([session], exerciseSlug);
    if (sets.length === 0) return [];
    return [
      {
        sessionId: String(session._id),
        date: session.date,
        e1rmKg: maxBy(withEstimates(sets), (set) => set.e1rmKg)?.e1rmKg ?? null,
        bestSet: sets.reduce((best, set) => (isBetterSet(set, best) ? set : best)),
        volumeKg: sets.reduce((total, set) => total + set.weightKg * set.reps, 0),
      },
    ];
  });
}

function isBetterSet(set: LiftedSet, than: LiftedSet): boolean {
  return set.weightKg > than.weightKg || (set.weightKg === than.weightKg && set.reps > than.reps);
}
