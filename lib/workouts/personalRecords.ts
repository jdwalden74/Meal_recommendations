import type { WorkoutSession } from "@/lib/interfaces";
import { estimateOneRepMax } from "@/lib/workouts/oneRepMax";

/** A ticked, non-warm-up set of at least one rep. Bodyweight sets have no weight: 0 kg added. */
export type LiftedSet = { weightKg: number; reps: number };

export type PersonalRecord =
  | { exerciseSlug: string; kind: "heaviest_weight"; weightKg: number; reps: number }
  | { exerciseSlug: string; kind: "best_e1rm"; weightKg: number; reps: number; e1rmKg: number }
  | { exerciseSlug: string; kind: "most_reps"; weightKg: number; reps: number };

export function liftedSets(sessions: WorkoutSession[], exerciseSlug: string): LiftedSet[] {
  return sessions
    .flatMap((session) => session.exercises)
    .filter((done) => done.exerciseSlug === exerciseSlug)
    .flatMap((done) => done.sets)
    .flatMap(({ completed, isWarmup, weightKg, reps }) =>
      completed && !isWarmup && reps !== undefined && reps >= 1 ? [{ weightKg: weightKg ?? 0, reps }] : []
    );
}

type EstimatedSet = LiftedSet & { e1rmKg: number };

/** Sets with weight on the bar (heaviest weight and e1RM leave bodyweight sets out). */
function loaded(sets: LiftedSet[]): LiftedSet[] {
  return sets.filter((set) => set.weightKg > 0);
}

/** Loaded sets that have an estimated 1RM (12 reps or fewer), with it. */
export function withEstimates(sets: LiftedSet[]): EstimatedSet[] {
  return loaded(sets).flatMap((set) => {
    const e1rmKg = estimateOneRepMax(set.weightKg, set.reps);
    return e1rmKg === null ? [] : [{ ...set, e1rmKg }];
  });
}

export function maxBy<T>(items: T[], score: (item: T) => number): T | undefined {
  return items.reduce<T | undefined>((best, item) => (best === undefined || score(item) > score(best) ? item : best), undefined);
}

function mostRepsAt(sets: LiftedSet[], weightKg: number): number {
  return Math.max(0, ...sets.filter((set) => set.weightKg === weightKg).map((set) => set.reps));
}

/**
 * PRs set in `session` against every earlier session in `history` (design §5.5): a heavier weight,
 * a better estimated 1RM, or more reps at a weight lifted before (bodyweight included). A PR needs
 * an earlier value of the same kind to beat, so a first-ever lift sets none.
 */
export function findPersonalRecords(session: WorkoutSession, history: WorkoutSession[]): PersonalRecord[] {
  const records: PersonalRecord[] = [];

  for (const exerciseSlug of new Set(session.exercises.map((done) => done.exerciseSlug))) {
    const before = liftedSets(history, exerciseSlug);
    const now = liftedSets([session], exerciseSlug);

    const heaviest = maxBy(loaded(now), (set) => set.weightKg);
    const previousHeaviest = maxBy(loaded(before), (set) => set.weightKg);
    if (heaviest && previousHeaviest && heaviest.weightKg > previousHeaviest.weightKg) {
      records.push({ exerciseSlug, kind: "heaviest_weight", weightKg: heaviest.weightKg, reps: heaviest.reps });
    }

    const best = maxBy(withEstimates(now), (set) => set.e1rmKg);
    const previousBest = maxBy(withEstimates(before), (set) => set.e1rmKg);
    if (best && previousBest && best.e1rmKg > previousBest.e1rmKg) {
      records.push({ exerciseSlug, kind: "best_e1rm", weightKg: best.weightKg, reps: best.reps, e1rmKg: best.e1rmKg });
    }

    for (const weightKg of new Set(now.map((set) => set.weightKg))) {
      const previousReps = mostRepsAt(before, weightKg);
      const reps = mostRepsAt(now, weightKg);
      if (previousReps > 0 && reps > previousReps) records.push({ exerciseSlug, kind: "most_reps", weightKg, reps });
    }
  }
  return records;
}
