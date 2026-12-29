import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { WorkoutSessionData, WorkoutTemplateData } from "@/lib/datalayer";
import { StartWorkoutButton } from "@/components/workouts/StartWorkoutButton";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { redirect } from "next/navigation";

export const metadata = { title: "Workouts – NutriPlan" };

const startClass = "bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl";

export default async function WorkoutsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");

  const userId = session.user.email;
  const [templates, active] = await Promise.all([
    new WorkoutTemplateData().getTemplates(userId),
    new WorkoutSessionData().getActiveSession(userId),
  ]);

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Workouts</h1>
          <Link href="/workouts/week" className="ml-auto mr-4 text-sm font-semibold text-emerald-600">
            This week
          </Link>
          <Link href="/workouts/history" className="mr-4 text-sm font-semibold text-emerald-600">
            History
          </Link>
          <Link
            href="/workouts/templates/new"
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            New template
          </Link>
        </div>

        {active ? (
          <Link
            href={`/workouts/session/${active._id}`}
            className="flex items-center justify-between mb-6 bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 rounded-xl px-4 py-3 font-semibold"
          >
            {active.name} in progress
            <span className="text-sm">Resume</span>
          </Link>
        ) : (
          <StartWorkoutButton label="Quick workout" className={`${startClass} mb-6`} />
        )}

        {templates.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">No templates yet. Make one for each workout you repeat.</p>
        ) : (
          <ul className="space-y-2">
            {templates.map((template) => (
              <li
                key={String(template._id)}
                className="flex items-center gap-3 bg-white dark:bg-slate-900 rounded-xl px-4 py-3 border border-slate-100 dark:border-slate-800"
              >
                <Link href={`/workouts/templates/${template._id}`} className="flex flex-1 items-center justify-between">
                  <span>
                    <span className="block font-semibold text-slate-900 dark:text-white">{template.name}</span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      {template.exercises.length} {template.exercises.length === 1 ? "exercise" : "exercises"}
                    </span>
                  </span>
                  <ChevronRight className="w-5 h-5 text-slate-400" />
                </Link>
                {!active && <StartWorkoutButton templateId={String(template._id)} label="Start" className={startClass} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
