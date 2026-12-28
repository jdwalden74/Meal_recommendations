import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ExerciseData, WorkoutSessionData } from "@/lib/datalayer";
import { exerciseProgress } from "@/lib/workouts/exerciseProgress";
import { describeDate } from "@/lib/workouts/history";
import { describeSet, describeWeight } from "@/lib/workouts/sessionSets";
import { ProgressChart } from "@/components/workouts/ProgressChart";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

export const metadata = { title: "Exercise progress – NutriPlan" };

const PROGRESS_LIMIT = 50; // sessions with this exercise, newest first

/** An exercise's progress (design §5.5): per session, the best estimated 1RM, best set and volume. */
export default async function ExerciseProgressPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");
  const userId = session.user.email;

  const { slug } = await params;
  const [[exercise], sessions] = await Promise.all([
    new ExerciseData().getExercisesBySlugs(userId, [slug]),
    new WorkoutSessionData().getFinishedSessionsWith(userId, slug, PROGRESS_LIMIT),
  ]);
  // A slug can match no library exercise (e.g. not seeded); the latest session's name snapshot stands in.
  const name = exercise?.name ?? sessions[0]?.exercises.find((done) => done.exerciseSlug === slug)?.exerciseName;
  if (!name) notFound();
  const points = exerciseProgress(sessions, slug);

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-4">
        <div>
          <Link href="/workouts/history" className="text-sm font-semibold text-emerald-600">
            ← History
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{name}</h1>
        </div>
        {points.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">No finished working sets yet.</p>
        ) : (
          <>
            <ProgressChart points={points} />
            <table className="w-full text-sm text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
              <thead className="text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Best set</th>
                  <th className="p-3">Est. 1RM</th>
                  <th className="p-3">Volume</th>
                </tr>
              </thead>
              <tbody className="text-slate-900 dark:text-white">
                {points.map((point) => (
                  <tr key={point.sessionId} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-3">
                      <Link href={`/workouts/session/${point.sessionId}`}>{describeDate(point.date)}</Link>
                    </td>
                    <td className="p-3">
                      {/* To one decimal, like the session record, so it's the weight actually lifted; 0 kg reads as reps. */}
                      {describeSet({ weightKg: point.bestSet.weightKg || undefined, reps: point.bestSet.reps, completed: true })}
                    </td>
                    <td className="p-3">{point.e1rmKg === null ? "–" : describeWeight(point.e1rmKg)}</td>
                    <td className="p-3">{point.volumeKg === 0 ? "–" : describeWeight(point.volumeKg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </main>
  );
}
