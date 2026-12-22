import type { Recipe, RecipeStep } from "@/lib/interfaces";

/** Reads stored steps, which may still be plain strings on recipes saved before timers existed. */
export function normalizeSteps(steps: Recipe["steps"]): RecipeStep[] {
  return steps.map((step) => (typeof step === "string" ? { text: step } : step));
}

/** The recipe form's minutes and seconds fields → `timerSeconds`, or no timer when the total isn't positive. */
export function toTimerSeconds(minutes: number, seconds: number): number | undefined {
  const total = Math.round(minutes * 60 + seconds);
  return total > 0 ? total : undefined;
}

/** 90 → "1:30", 3600 → "1:00:00". */
export function formatTimer(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}
