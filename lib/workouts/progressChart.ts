import type { ProgressPoint } from "@/lib/workouts/exerciseProgress";
import { DEFAULT_WEIGHT_UNIT, describeWeight, displayWeight } from "@/lib/workouts/sessionSets";

export type ProgressMetric = "e1rm" | "bestSet" | "volume";

/** The chart's tabs (design §5.5), each with how its values read: a best set as lifted, to one decimal. */
export const PROGRESS_METRICS: { metric: ProgressMetric; label: string; describe: (kg: number) => string }[] = [
  { metric: "e1rm", label: "Est. 1RM", describe: describeWeight },
  { metric: "bestSet", label: "Best set", describe: (kg) => `${displayWeight({ weightKg: kg, completed: true })} ${DEFAULT_WEIGHT_UNIT}` },
  { metric: "volume", label: "Volume", describe: describeWeight },
];

export interface ChartDot {
  date: string;
  kg: number;
  x: number;
  y: number;
}

export interface ChartLayout {
  dots: ChartDot[];
  minKg: number;
  maxKg: number;
}

/** The session's value of the metric in kg, or null when it has none (no e1RM, or nothing but bodyweight). */
function valueOf(point: ProgressPoint, metric: ProgressMetric): number | null {
  if (metric === "e1rm") return point.e1rmKg;
  const kg = metric === "bestSet" ? point.bestSet.weightKg : point.volumeKg;
  return kg === 0 ? null : kg;
}

/**
 * Newest-first progress points as dots in a `width` × `height` box: oldest on the left, evenly spaced,
 * lowest value at the bottom and highest at the top (a flat line, or one dot, sits in the middle).
 * Sessions without a value are left out; null when none has one.
 */
export function chartLayout(points: ProgressPoint[], metric: ProgressMetric, width: number, height: number): ChartLayout | null {
  const values = [...points].reverse().flatMap((point) => {
    const kg = valueOf(point, metric);
    return kg === null ? [] : [{ date: point.date, kg }];
  });
  if (values.length === 0) return null;

  const minKg = Math.min(...values.map((value) => value.kg));
  const maxKg = Math.max(...values.map((value) => value.kg));
  const xOf = (index: number) => (values.length === 1 ? width / 2 : (index * width) / (values.length - 1));
  const yOf = (kg: number) => (maxKg === minKg ? height / 2 : height - ((kg - minKg) / (maxKg - minKg)) * height);
  return { minKg, maxKg, dots: values.map((value, index) => ({ ...value, x: xOf(index), y: yOf(value.kg) })) };
}
