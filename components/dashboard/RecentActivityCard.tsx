import { format, parseISO } from "date-fns";
import { Footprints } from "lucide-react";
import type { DayTotals } from "@/lib/activity/dailyActivity";

/** Recent steps and active calories, one row per day that measured either. Display only. */
export function RecentActivityCard({ days }: { days: DayTotals[] }) {
  // The in-app workout source records 0 steps and calories, so its days have nothing to show here.
  const measured = days.filter((day) => day.steps > 0 || day.activeCalories > 0);
  if (measured.length === 0) return null;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-5">
      <div className="flex items-center gap-2 mb-3">
        <Footprints className="w-4 h-4 text-emerald-500" />
        <h2 className="font-semibold text-slate-900 dark:text-white text-sm">Recent activity</h2>
      </div>
      <ul className="space-y-1.5">
        {measured.map(({ date, steps, activeCalories }) => (
          <li key={date} className="flex justify-between text-sm text-slate-700 dark:text-slate-300">
            <span className="font-medium">{format(parseISO(date), "EEE, MMM d")}</span>
            <span>
              {Math.round(steps).toLocaleString("en-US")} steps · {Math.round(activeCalories).toLocaleString("en-US")} active kcal
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
