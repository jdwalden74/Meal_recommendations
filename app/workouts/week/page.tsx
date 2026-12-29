import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ExerciseData, UserPreferencesData, WorkoutSessionData } from "@/lib/datalayer";
import type { MuscleGroup } from "@/lib/interfaces";
import { DEFAULT_WEEKLY_WORKOUT_GOAL, isValidIsoDate } from "@/lib/validation";
import { describeDate, weekStartOf } from "@/lib/workouts/history";
import { localIsoDate } from "@/lib/workouts/sessionApi";
import { describeWeight } from "@/lib/workouts/sessionSets";
import { weekStreak } from "@/lib/workouts/weekStreak";
import { weeklyMuscleSets, weeklyMuscleVolume } from "@/lib/workouts/weeklyMuscleSets";
import { LocalDaySync } from "@/components/workouts/LocalDaySync";
import { addDays, addWeeks, format, parseISO } from "date-fns";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata = { title: "This week – NutriPlan" };

const PATH = "/workouts/week";
const STREAK_LOOKBACK_WEEKS = 52; // the streak counts back at most a year

const isoDate = (day: Date) => format(day, "yyyy-MM-dd");

/** This week's workouts (design §5.7): sets and volume per muscle group, sessions vs. the weekly goal, week streak. */
export default async function WeeklySummaryPage({ searchParams }: { searchParams: Promise<{ today?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");
  const userId = session.user.email;

  // The user's day from the browser (LocalDaySync); the server's day only until that arrives.
  const { today: browserToday } = await searchParams;
  const today = isValidIsoDate(browserToday) ? browserToday : localIsoDate(new Date());
  const weekStart = weekStartOf(today);
  const weekStartDay = parseISO(weekStart);
  const [sessions, preferences] = await Promise.all([
    new WorkoutSessionData().getSessionsInRange(
      userId,
      isoDate(addWeeks(weekStartDay, -STREAK_LOOKBACK_WEEKS)),
      isoDate(addDays(weekStartDay, 6))
    ),
    new UserPreferencesData().getPreferences(userId),
  ]);
  const finished = sessions.filter((workout) => workout.finishedAt);
  const thisWeek = finished.filter((workout) => weekStartOf(workout.date) === weekStart);
  const slugs = [...new Set(thisWeek.flatMap((workout) => workout.exercises.map((done) => done.exerciseSlug)))];
  const exercises = slugs.length ? await new ExerciseData().getExercisesBySlugs(userId, slugs) : [];

  const goal = preferences?.weeklyWorkoutGoal ?? DEFAULT_WEEKLY_WORKOUT_GOAL;
  const dates = finished.map((workout) => workout.date);
  const streak = weekStreak(dates, goal, today);
  const sets = weeklyMuscleSets(thisWeek, exercises);
  const volume = weeklyMuscleVolume(thisWeek, exercises);
  const muscles = (Object.entries(sets) as [MuscleGroup, number][]).sort(([, a], [, b]) => b - a);

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <LocalDaySync path={PATH} today={today} />
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-4">
        <div>
          <Link href="/workouts" className="text-sm font-semibold text-emerald-600">
            ← Workouts
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">This week</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Week of {describeDate(weekStart)}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <p className="bg-white dark:bg-slate-900 rounded-xl px-4 py-3 border border-slate-100 dark:border-slate-800 text-slate-900 dark:text-white">
            <span className="block text-2xl font-bold">
              {thisWeek.length} of {goal}
            </span>
            workouts
          </p>
          <p className="bg-white dark:bg-slate-900 rounded-xl px-4 py-3 border border-slate-100 dark:border-slate-800 text-slate-900 dark:text-white">
            <span className="block text-2xl font-bold">{streak}</span>
            {streak === 1 ? "week" : "weeks"} in a row
          </p>
        </div>
        {muscles.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">No finished working sets this week yet.</p>
        ) : (
          <table className="w-full text-sm text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr>
                <th className="p-3">Muscle</th>
                <th className="p-3">Sets</th>
                <th className="p-3">Volume</th>
              </tr>
            </thead>
            <tbody className="text-slate-900 dark:text-white">
              {muscles.map(([muscle, count]) => (
                <tr key={muscle} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="p-3 capitalize">{muscle}</td>
                  <td className="p-3">{count}</td>
                  <td className="p-3">{volume[muscle] ? describeWeight(volume[muscle]) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}
