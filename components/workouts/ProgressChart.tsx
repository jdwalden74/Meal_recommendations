"use client";
import { useState } from "react";
import { clsx } from "clsx";
import type { ProgressPoint } from "@/lib/workouts/exerciseProgress";
import {
  type ProgressMetric,
  PROGRESS_METRICS,
  chartLayout,
} from "@/lib/workouts/progressChart";
import { describeDate } from "@/lib/workouts/history";

// The plot's size in SVG units; it scales to the card's width. PADDING keeps edge dots inside.
const WIDTH = 300;
const HEIGHT = 120;
const PADDING = 6;

/** An exercise's progress as a plain SVG line chart, with a tab per metric (design §5.5). */
export function ProgressChart({ points }: { points: ProgressPoint[] }) {
  const [metric, setMetric] = useState<ProgressMetric>("e1rm");
  const { label, describe } = PROGRESS_METRICS.find(
    (each) => each.metric === metric,
  )!;
  const layout = chartLayout(points, metric, WIDTH, HEIGHT);

  return (
    <section className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-100 dark:border-slate-800 space-y-3">
      <div role="group" aria-label="Chart" className="flex gap-2">
        {PROGRESS_METRICS.map((tab) => (
          <button
            key={tab.metric}
            type="button"
            aria-pressed={tab.metric === metric}
            onClick={() => setMetric(tab.metric)}
            className={clsx(
              "text-sm font-semibold px-3 py-1 rounded-lg",
              tab.metric === metric
                ? "bg-emerald-500 text-white"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {layout ? (
        <>
          <svg
            viewBox={`${-PADDING} ${-PADDING} ${WIDTH + 2 * PADDING} ${HEIGHT + 2 * PADDING}`}
            role="img"
            aria-label={`${label} from ${describe(layout.minKg)} to ${describe(layout.maxKg)}`}
            className="w-full h-40 text-emerald-500"
          >
            <polyline
              points={layout.dots.map((dot) => `${dot.x},${dot.y}`).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            />
            {layout.dots.map((dot) => (
              <circle
                key={dot.date + dot.x}
                cx={dot.x}
                cy={dot.y}
                r={3}
                fill="currentColor"
              >
                <title>{`${describeDate(dot.date)}: ${describe(dot.kg)}`}</title>
              </circle>
            ))}
          </svg>
          <p className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Low {describe(layout.minKg)}</span>
            <span>High {describe(layout.maxKg)}</span>
          </p>
        </>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No {label} to chart yet.
        </p>
      )}
    </section>
  );
}
