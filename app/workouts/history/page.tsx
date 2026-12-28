import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { WorkoutSessionData } from "@/lib/datalayer";
import { describeDate, groupByWeek } from "@/lib/workouts/history";
import { describeSummary, sessionSummary } from "@/lib/workouts/sessionSummary";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { redirect } from "next/navigation";

export const metadata = { title: "Workout history – NutriPlan" };

// Enough for about a year of workouts at 2 a week; older history waits for paging if it's ever needed.
const HISTORY_LIMIT = 100;

export default async function WorkoutHistoryPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");

  const sessions = await new WorkoutSessionData().getFinishedSessions(session.user.email, HISTORY_LIMIT);

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-6">
        <div>
          <Link href="/workouts" className="text-sm font-semibold text-emerald-600">
            ← Workouts
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">History</h1>
        </div>
        {sessions.length === 0 && <p className="text-slate-500 dark:text-slate-400">No finished workouts yet.</p>}
        {groupByWeek(sessions).map((week) => (
          <section key={week.weekStart} className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400">Week of {describeDate(week.weekStart)}</h2>
            <ul className="space-y-2">
              {week.sessions.map((workout) => (
                <li key={String(workout._id)}>
                  <Link
                    href={`/workouts/session/${workout._id}`}
                    className="flex items-center justify-between bg-white dark:bg-slate-900 rounded-xl px-4 py-3 border border-slate-100 dark:border-slate-800"
                  >
                    <span>
                      <span className="block font-semibold text-slate-900 dark:text-white">{workout.name}</span>
                      <span className="text-sm text-slate-500 dark:text-slate-400">
                        {describeDate(workout.date)} · {describeSummary(sessionSummary(workout.exercises, workout.startedAt, workout.finishedAt!))}
                      </span>
                    </span>
                    <ChevronRight className="w-5 h-5 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
