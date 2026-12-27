import type { SessionExercise, WorkoutSet } from "@/lib/interfaces";

const JSON_HEADERS = { "Content-Type": "application/json" };
const LAST_SETS_TIMEOUT_MS = 5000; // then the exercise is added without last time's sets

/** Saves a session's exercises; true when the server accepted them. */
export async function putExercises(sessionId: string, exercises: SessionExercise[]): Promise<boolean> {
  const res = await fetch(`/api/workouts/sessions/${sessionId}`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ exercises }),
  });
  return res.ok;
}

/** The local calendar day as "YYYY-MM-DD": a session is dated by the user's day, like a meal plan. */
export function localIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Starts a workout today, from a template or empty. Returns the session to open: the new one, or the
 * unfinished one that stopped it starting (409); null when it couldn't start, offline included.
 */
export async function startSession(templateId?: string): Promise<string | null> {
  try {
    const res = await fetch("/api/workouts/sessions", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ date: localIsoDate(new Date()), templateId }),
    });
    if (res.status !== 201 && res.status !== 409) return null;
    const body = await res.json();
    return String(res.status === 201 ? body.insertedId : body.sessionId);
  } catch {
    return null;
  }
}

/** What was done last time for this exercise: its completed sets, or none (also when the lookup fails). */
export async function fetchLastSets(exerciseSlug: string): Promise<WorkoutSet[]> {
  try {
    const res = await fetch(`/api/workouts/exercises/${encodeURIComponent(exerciseSlug)}/last`, {
      signal: AbortSignal.timeout(LAST_SETS_TIMEOUT_MS),
    });
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

/**
 * Finishes the session; true when it is finished. Call it only after a save of this session
 * succeeded: the session is then the user's, so a 404 means an earlier finish whose reply was lost.
 */
export async function finishSession(sessionId: string): Promise<boolean> {
  const res = await fetch(`/api/workouts/sessions/${sessionId}/finish`, { method: "POST" });
  return res.ok || res.status === 404;
}
