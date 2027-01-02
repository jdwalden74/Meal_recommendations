import type { Meal } from "@/lib/interfaces";

/** The meal marked as skipped (not eaten) at `now`, or no longer skipped. */
export function withSkipped<T extends Meal>(meal: T, skipped: boolean, now = new Date()): T {
  return { ...meal, skipped, skippedAt: skipped ? now.toISOString() : undefined };
}
