import type { Recipe, RecipeStep } from "@/lib/interfaces";
import { MAX_TIMER_SECONDS, MIN_TIMER_SECONDS } from "@/lib/validation";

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

const SECONDS_PER_UNIT: Record<string, number> = { h: 3600, m: 60, s: 1 };

// "10 minutes", "25–30 min" (the range's second number is skipped), "1.5 hrs", "a 10-minute rest".
const DURATION = /(\d+(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?)?[\s-]*(h(?:ours?|rs?)?|m(?:inutes?|ins?)|s(?:econds?|ecs?))\b/gi;
// What may sit between the parts of one duration, as in "1 hour and 15 minutes".
const COMPOUND_GAP = /^\s*(?:and\s*)?$/i;

/**
 * Timer lengths in seconds mentioned in a step's text, in order, for suggesting a timer. A range
 * counts as its lower bound, consecutive parts ("1 hour 15 minutes") as one duration, and lengths
 * a step timer can't have are left out.
 */
export function findDurations(text: string): number[] {
  const durations: number[] = [];
  let previousEnd = -1;
  for (const match of text.matchAll(DURATION)) {
    const seconds = Number(match[1]) * SECONDS_PER_UNIT[match[2][0].toLowerCase()];
    const continuesPrevious = durations.length > 0 && COMPOUND_GAP.test(text.slice(previousEnd, match.index));
    if (continuesPrevious) durations[durations.length - 1] += seconds;
    else durations.push(seconds);
    previousEnd = match.index + match[0].length;
  }
  return durations
    .map(Math.round)
    .filter((seconds) => seconds >= MIN_TIMER_SECONDS && seconds <= MAX_TIMER_SECONDS);
}
