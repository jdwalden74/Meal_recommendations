"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { startSession } from "@/lib/workouts/sessionApi";

type Status = "idle" | "starting" | "failed";

/**
 * Starts a workout (from the template, or empty) and opens it. Disabled while starting, and through
 * the navigation after, so a double tap can't start two workouts.
 */
export function StartWorkoutButton({ templateId, label, className }: { templateId?: string; label: string; className: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");

  async function start() {
    setStatus("starting");
    const sessionId = await startSession(templateId);
    if (!sessionId) return setStatus("failed");
    router.push(`/workouts/session/${sessionId}`);
  }

  return (
    <>
      <button onClick={start} disabled={status === "starting"} className={className}>
        {label}
      </button>
      {status === "failed" && (
        <span role="alert" className="text-xs text-red-600">
          Couldn&apos;t start. Try again.
        </span>
      )}
    </>
  );
}
