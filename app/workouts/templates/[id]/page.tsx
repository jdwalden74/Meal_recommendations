import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ExerciseData, WorkoutTemplateData } from "@/lib/datalayer";
import { TemplateBuilder } from "@/components/workouts/TemplateBuilder";
import { isObjectId } from "@/lib/validation";
import { toDraftExercises } from "@/lib/workouts/templateDraft";
import { notFound, redirect } from "next/navigation";

export const metadata = { title: "Workout template – NutriPlan" };

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");
  const userId = session.user.email;

  const { id } = await params;
  if (!isObjectId(id)) notFound();

  const template = await new WorkoutTemplateData().getTemplate(userId, id);
  if (!template) notFound();
  const slugs = template.exercises.map((exercise) => exercise.exerciseSlug);
  const exercises = await new ExerciseData().getExercisesBySlugs(userId, slugs);
  const names = new Map(exercises.map((exercise) => [exercise.slug, exercise.name]));

  return (
    <TemplateBuilder
      saved={{ id, name: template.name, exercises: toDraftExercises(template.exercises, names) }}
    />
  );
}
