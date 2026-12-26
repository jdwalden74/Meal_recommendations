import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { WorkoutSessionData } from "@/lib/datalayer";
import { SessionLogger } from "@/components/workouts/SessionLogger";
import { isObjectId } from "@/lib/validation";
import { notFound, redirect } from "next/navigation";

export const metadata = { title: "Workout – NutriPlan" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");
  const userId = session.user.email;

  const { id } = await params;
  if (!isObjectId(id)) notFound();
  const sessionData = new WorkoutSessionData();
  const workout = await sessionData.getSession(userId, id);
  if (!workout) notFound();
  if (workout.finishedAt) redirect("/workouts");

  // What was done last time, per exercise, for the "last" column (design §5.3).
  const lastSets = await Promise.all(
    workout.exercises.map(async ({ exerciseSlug }) => {
      const last = await sessionData.getLastFinishedWith(userId, exerciseSlug);
      const done = last?.exercises.find((exercise) => exercise.exerciseSlug === exerciseSlug);
      return done?.sets.filter((set) => set.completed) ?? [];
    })
  );

  return <SessionLogger sessionId={id} name={workout.name} initialExercises={workout.exercises} lastSets={lastSets} />;
}
