import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { WorkoutSessionData } from "@/lib/datalayer";
import type { SessionExercise } from "@/lib/interfaces";
import { SessionLogger } from "@/components/workouts/SessionLogger";
import { WorkoutRecord } from "@/components/workouts/WorkoutRecord";
import { isObjectId } from "@/lib/validation";
import { completedSets } from "@/lib/workouts/prefill";
import { notFound, redirect } from "next/navigation";

export const metadata = { title: "Workout – NutriPlan" };

interface SessionPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}

/** A workout in progress to log, or a finished one read-only (`?edit=1` to change it, design §5.4). */
export default async function SessionPage({ params, searchParams }: SessionPageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");
  const userId = session.user.email;

  const { id } = await params;
  if (!isObjectId(id)) notFound();
  const workout = await new WorkoutSessionData().getSession(userId, id);
  if (!workout) notFound();
  const editing = workout.finishedAt !== undefined && (await searchParams).edit === "1";
  if (workout.finishedAt && !editing) return <WorkoutRecord workout={{ ...workout, finishedAt: workout.finishedAt }} />;

  // Not when editing: the last finished session can be the one being edited.
  const lastSets = editing ? {} : await lastSetsByExercise(userId, workout.exercises);
  return <SessionLogger sessionId={id} name={workout.name} startedAt={workout.startedAt} initialExercises={workout.exercises} initialLastSets={lastSets} editing={editing} />;
}

/** What was done last time, by exercise slug, for the "last" column (design §5.3). */
async function lastSetsByExercise(userId: string, exercises: SessionExercise[]) {
  const sessionData = new WorkoutSessionData();
  const slugs = [...new Set(exercises.map((exercise) => exercise.exerciseSlug))];
  return Object.fromEntries(
    await Promise.all(
      slugs.map(async (slug) => [slug, completedSets(await sessionData.getLastFinishedWith(userId, slug), slug)])
    )
  );
}
