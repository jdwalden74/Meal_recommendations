import type { WeightUnit } from "@/lib/interfaces";

/** The international pound, exactly (docs/design/workout-tracker.md §6). */
export const KG_PER_LB = 0.45359237;

/** A weight typed in `unit`, in kg (the stored unit). */
export function toKg(weight: number, unit: WeightUnit): number {
  return unit === "lb" ? weight * KG_PER_LB : weight;
}

/** A stored kg weight in `unit`. Unrounded: rounding is up to the display. */
export function fromKg(weightKg: number, unit: WeightUnit): number {
  return unit === "lb" ? weightKg / KG_PER_LB : weightKg;
}
