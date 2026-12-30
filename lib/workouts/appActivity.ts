import type { ActivityWorkout, DailyActivityFields, WorkoutSession } from "@/lib/interfaces";
import { sessionMinutes } from "@/lib/workouts/sessionSummary";

/**
 * A day's finished sessions as that day's "app" activity record: one strength workout each, oldest
 * first. Steps and calories are 0 because the app doesn't measure them (design §7: no estimates).
 * Built from every session that day, since an upsert replaces the day's whole workouts list.
 */
export function appActivityFor(sessions: WorkoutSession[]): DailyActivityFields {
  const workouts = sessions
    .filter((session) => session.finishedAt)
    .map((session): ActivityWorkout => ({
      type: "strength",
      start: session.startedAt,
      durationMinutes: sessionMinutes(session.startedAt, session.finishedAt!),
    }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  return { steps: 0, activeCalories: 0, workouts };
}
