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

// A number as recipes write it: "10", "1.5", ".5", "1/2", "1 1/2".
const NUMBER = String.raw`(?:\d+\s+)?\d+\/\d+|\d*\.?\d+`;
const UNIT = String.raw`h(?:ours?|rs?)?|m(?:inutes?|ins?)|s(?:econds?|ecs?)`;
// "10 minutes", "a 10-minute rest", and ranges, of which only the lower bound is kept: "25–30 min",
// "1 to 2 hours", "between 25 and 30 minutes". The lookbehind stops a match starting mid-number.
const DURATION = new RegExp(
  String.raw`(?<![\d./])(?:between\s+(${NUMBER})\s+and\s+(?:${NUMBER})|(${NUMBER})(?:\s*(?:-|–|—|to)\s*(?:${NUMBER}))?)[\s-]*(${UNIT})\b`,
  "gi"
);
// What may sit between the parts of one duration, as in "1 hour and 15 minutes" or "1 hour, 15 minutes".
const COMPOUND_GAP = /^\s*,?\s*(?:and\s*)?$/i;

/** "1 1/2" → 1.5, "1/2" → 0.5, "2.5" → 2.5. */
function parseNumber(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .reduce((sum, part) => {
      const [numerator, denominator] = part.split("/").map(Number);
      return sum + (denominator === undefined ? numerator : numerator / denominator);
    }, 0);
}

/**
 * Timer lengths in seconds mentioned in a step's text, in order, for suggesting a timer. A range
 * counts as its lower bound, consecutive parts ("1 hour 15 minutes") as one duration, and lengths
 * a step timer can't have are left out.
 */
export function findDurations(text: string): number[] {
  const durations: number[] = [];
  let previousEnd = -1;
  for (const match of text.matchAll(DURATION)) {
    const [, betweenLower, lower, unit] = match;
    const seconds = parseNumber(betweenLower ?? lower) * SECONDS_PER_UNIT[unit[0].toLowerCase()];
    const continuesPrevious = durations.length > 0 && COMPOUND_GAP.test(text.slice(previousEnd, match.index));
    if (continuesPrevious) durations[durations.length - 1] += seconds;
    else durations.push(seconds);
    previousEnd = match.index + match[0].length;
  }
  return durations
    .map(Math.round)
    .filter((seconds) => seconds >= MIN_TIMER_SECONDS && seconds <= MAX_TIMER_SECONDS);
}
