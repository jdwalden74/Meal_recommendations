import { addWeeks, format, parseISO } from "date-fns";
import { ExerciseData, WorkoutSessionData } from "@/lib/datalayer";
import type { Exercise, WorkoutSession } from "@/lib/interfaces";
import type { Stat, StatValue, StatsContext, StatsDataSource } from "@/lib/stats/types";
import { weekStartOf } from "@/lib/workouts/history";
import { liftedSets, maxBy, withEstimates } from "@/lib/workouts/personalRecords";
import { sessionSummary } from "@/lib/workouts/sessionSummary";
import { weeklyMuscleSets } from "@/lib/workouts/weeklyMuscleSets";
import { sessionsInWeek } from "@/lib/workouts/weekStreak";

// Workout stats for Wrapped (docs/design/workout-tracker.md §7). Only finished sessions and their
// ticked, non-warm-up sets count; `basis` is unset because planned vs. eaten doesn't apply.

const SOURCE_ID = "workouts";
const TOP_EXERCISES = 5;
const TOP_PRS = 5;
const ONE_DECIMAL = 10;

type MuscleLibrary = Pick<Exercise, "slug" | "primaryMuscles" | "secondaryMuscles">[];

/** A session with the library entries of its exercises, for the sets-per-muscle stat. */
export interface WorkoutRecord {
  session: WorkoutSession;
  exercises: MuscleLibrary;
}

export const workoutsSource: StatsDataSource<WorkoutRecord> = {
  id: SOURCE_ID,
  label: "Workouts",
  async load({ userId, range }: StatsContext) {
    const sessions = await new WorkoutSessionData().getSessionsInRange(userId, range.from, range.to);
    const slugs = [...new Set(sessions.flatMap((session) => session.exercises.map((done) => done.exerciseSlug)))];
    const library = slugs.length ? await new ExerciseData().getExercisesBySlugs(userId, slugs) : [];
    return sessions.map((session) => ({
      session,
      exercises: library.filter((exercise) => session.exercises.some((done) => done.exerciseSlug === exercise.slug)),
    }));
  },
  compute: computeWorkoutStats,
};

/** The workout stats for `records`; none without a finished session, and no ranking with nothing in it. */
export function computeWorkoutStats(records: WorkoutRecord[], { range }: StatsContext): Stat[] {
  const sessions = records.map((record) => record.session).filter((session) => session.finishedAt);
  if (sessions.length === 0) return [];

  const stat = (id: string, title: string, value: StatValue, sampleSize = sessions.length): Stat => ({
    id: `${SOURCE_ID}.${id}`,
    sourceId: SOURCE_ID,
    title,
    value,
    sampleSize,
  });
  const summaries = sessions.map((session) => sessionSummary(session.exercises, session.startedAt, session.finishedAt!));
  const library = records.flatMap((record) => record.exercises);
  const weeks = sessionsPerWeek(sessions, range.from, range.to);
  const setsByMuscle = Object.entries(weeklyMuscleSets(sessions, library)).map(([label, value]) => ({ label, value }));

  const stats = [
    stat("sessions", "Workouts", { kind: "number", value: sessions.length, unit: "workouts" }),
    stat("totalMinutes", "Time lifting", { kind: "number", value: sum(summaries.map((s) => s.minutes)), unit: "min" }),
    stat("totalVolume", "Weight moved", { kind: "number", value: Math.round(sum(summaries.map((s) => s.volumeKg))), unit: "kg" }),
    stat("topExercises", "Top exercises (workouts)", { kind: "ranking", items: topExercises(sessions) }),
    stat("prs", "Biggest est. 1RM gains (kg)", { kind: "ranking", items: oneRepMaxGains(sessions) }),
    stat("setsByMuscle", "Sets per muscle group", { kind: "ranking", items: setsByMuscle.sort((a, b) => b.value - a.value) }),
    stat("weeklySeries", "Workouts per week", { kind: "series", points: weeks }),
    stat("longestStreak", "Longest run of weeks with a workout", { kind: "number", value: longestRun(weeks), unit: "weeks" }),
  ];
  return stats.filter(({ value }) => value.kind !== "ranking" || value.items.length > 0); // no empty rankings
}

/** Exercises by the number of sessions with a lifted set of them, most first, named as last logged. */
function topExercises(sessions: WorkoutSession[]): { label: string; value: number }[] {
  const counts = new Map<string, { label: string; value: number }>();
  for (const session of oldestFirst(sessions)) {
    for (const slug of new Set(session.exercises.map((done) => done.exerciseSlug))) {
      if (liftedSets([session], slug).length === 0) continue;
      counts.set(slug, { label: exerciseName(session, slug), value: (counts.get(slug)?.value ?? 0) + 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.value - a.value).slice(0, TOP_EXERCISES);
}

/**
 * Per exercise, the best estimated 1RM in its last session in the range minus that in its first
 * (design §7: "first vs. last in range"); only gains, biggest first, to one decimal place (kg).
 */
function oneRepMaxGains(sessions: WorkoutSession[]): { label: string; value: number }[] {
  const ordered = oldestFirst(sessions);
  const slugs = new Set(ordered.flatMap((session) => session.exercises.map((done) => done.exerciseSlug)));
  const gains = [...slugs].flatMap((slug) => {
    const bests = ordered.flatMap((session) => {
      const best = maxBy(withEstimates(liftedSets([session], slug)), (set) => set.e1rmKg);
      return best ? [{ e1rmKg: best.e1rmKg, name: exerciseName(session, slug) }] : [];
    });
    const gain = bests.length > 1 ? bests.at(-1)!.e1rmKg - bests[0].e1rmKg : 0;
    return gain > 0 ? [{ label: bests.at(-1)!.name, value: Math.round(gain * ONE_DECIMAL) / ONE_DECIMAL }] : [];
  });
  return gains.sort((a, b) => b.value - a.value).slice(0, TOP_PRS);
}

/** Sessions in each Sunday-start week that touches the range, zeros included, oldest first. */
function sessionsPerWeek(sessions: WorkoutSession[], from: string, to: string): { date: string; value: number }[] {
  const dates = sessions.map((session) => session.date);
  const points = [];
  for (let week = weekStartOf(from); week <= to; week = format(addWeeks(parseISO(week), 1), "yyyy-MM-dd")) {
    points.push({ date: week, value: sessionsInWeek(dates, week) });
  }
  return points;
}

/** The most consecutive weeks with at least one workout. */
function longestRun(weeks: { value: number }[]): number {
  let longest = 0;
  let current = 0;
  for (const week of weeks) {
    current = week.value > 0 ? current + 1 : 0;
    longest = Math.max(longest, current);
  }
  return longest;
}

/** The exercise's name as logged in `session`, which includes it. */
function exerciseName(session: WorkoutSession, slug: string): string {
  return session.exercises.find((done) => done.exerciseSlug === slug)!.exerciseName;
}

function oldestFirst(sessions: WorkoutSession[]): WorkoutSession[] {
  return [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.startedAt.getTime() - b.startedAt.getTime());
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
