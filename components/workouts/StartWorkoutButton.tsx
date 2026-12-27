"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { startSession } from "@/lib/workouts/sessionApi";

/** Starts a workout (from the template, or empty) and opens it. */
export function StartWorkoutButton({ templateId, label, className }: { templateId?: string; label: string; className: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  async function start() {
    const sessionId = await startSession(templateId);
    setFailed(sessionId === null);
    if (sessionId) router.push(`/workouts/session/${sessionId}`);
  }

  return (
    <>
      <button onClick={start} className={className}>
        {label}
      </button>
      {failed && (
        <span role="alert" className="text-xs text-red-600">
          Couldn&apos;t start. Try again.
        </span>
      )}
    </>
  );
}
