import type { SessionExercise } from "@/lib/interfaces";

/** Saves a session's exercises; true when the server accepted them. */
export async function putExercises(sessionId: string, exercises: SessionExercise[]): Promise<boolean> {
  const res = await fetch(`/api/workouts/sessions/${sessionId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ exercises }),
  });
  return res.ok;
}
