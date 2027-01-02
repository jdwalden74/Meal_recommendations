import type { StatValue } from "@/lib/stats/types";

/** A number or text stat as one line, e.g. "1,860 kcal"; rankings are shown item by item instead. */
export function describeValue(value: StatValue): string {
  if (value.kind === "number") return [value.value.toLocaleString("en-US"), value.unit].filter(Boolean).join(" ");
  if (value.kind === "text") return value.value;
  return "";
}

/** A change from the previous period, e.g. "+5 days vs. previous period". */
export function describeChange(change: number, unit?: string): string {
  if (change === 0) return "Same as the previous period";
  const sign = change > 0 ? "+" : "−";
  return `${sign}${[Math.abs(change).toLocaleString("en-US"), unit].filter(Boolean).join(" ")} vs. previous period`;
}
