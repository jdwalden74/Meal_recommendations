import type { WorkoutSession, WorkoutSet } from "@/lib/interfaces";
import { estimateOneRepMax, isWorkingSet } from "@/lib/workouts/oneRepMax";

type WorkingSet = WorkoutSet & { weightKg: number; reps: number };

export type PersonalRecord =
  | { exerciseSlug: string; kind: "heaviest_weight"; weightKg: number; reps: number }
  | { exerciseSlug: string; kind: "best_e1rm"; weightKg: number; reps: number; e1rmKg: number }
  | { exerciseSlug: string; kind: "most_reps"; weightKg: number; reps: number };

function workingSets(sessions: WorkoutSession[], exerciseSlug: string): WorkingSet[] {
  return sessions
    .flatMap((session) => session.exercises)
    .filter((done) => done.exerciseSlug === exerciseSlug)
    .flatMap((done) => done.sets.filter(isWorkingSet));
}

function bestBy(sets: WorkingSet[], score: (set: WorkingSet) => number | null): [WorkingSet, number] | null {
  let best: [WorkingSet, number] | null = null;
  for (const set of sets) {
    const value = score(set);
    if (value !== null && (best === null || value > best[1])) best = [set, value];
  }
  return best;
}

const e1rm = (set: WorkingSet) => estimateOneRepMax(set.weightKg, set.reps);

/**
 * PRs set in `session` against every earlier session in `history` (design §5.5): a heavier weight,
 * a better estimated 1RM, or more reps at a weight lifted before. Only working sets count, and an
 * exercise with no history has nothing to beat, so it sets no PRs.
 */
export function findPersonalRecords(session: WorkoutSession, history: WorkoutSession[]): PersonalRecord[] {
  const records: PersonalRecord[] = [];
  const slugs = new Set(session.exercises.map((done) => done.exerciseSlug));

  for (const exerciseSlug of slugs) {
    const before = workingSets(history, exerciseSlug);
    const now = workingSets([session], exerciseSlug);
    if (before.length === 0 || now.length === 0) continue;

    const heaviest = bestBy(now, (set) => set.weightKg);
    if (heaviest && heaviest[1] > bestBy(before, (set) => set.weightKg)![1]) {
      records.push({ exerciseSlug, kind: "heaviest_weight", weightKg: heaviest[0].weightKg, reps: heaviest[0].reps });
    }

    const bestEstimate = bestBy(now, e1rm);
    const previousEstimate = bestBy(before, e1rm);
    if (bestEstimate && (previousEstimate === null || bestEstimate[1] > previousEstimate[1])) {
      const [set, e1rmKg] = bestEstimate;
      records.push({ exerciseSlug, kind: "best_e1rm", weightKg: set.weightKg, reps: set.reps, e1rmKg });
    }

    for (const weightKg of new Set(now.map((set) => set.weightKg))) {
      const repsAt = (sets: WorkingSet[]) => bestBy(sets.filter((set) => set.weightKg === weightKg), (set) => set.reps);
      const previous = repsAt(before);
      const current = repsAt(now)!;
      if (previous && current[1] > previous[1]) records.push({ exerciseSlug, kind: "most_reps", weightKg, reps: current[1] });
    }
  }
  return records;
}
