import { clsx } from "clsx";
import { formatTimer } from "@/lib/recipeSteps";

/** The rest countdown along the bottom of the session screen; at zero it turns into an alert. */
export function RestBar({ secondsLeft, onDismiss }: { secondsLeft: number; onDismiss: () => void }) {
  const over = secondsLeft === 0;
  return (
    <div
      role={over ? "alert" : "timer"}
      className={clsx(
        "fixed inset-x-0 bottom-0 z-40 flex items-center justify-between px-4 py-3 font-semibold text-white",
        over ? "bg-amber-500 animate-pulse" : "bg-slate-900"
      )}
    >
      <span>{over ? "Rest over: next set" : `Rest ${formatTimer(secondsLeft)}`}</span>
      <button onClick={onDismiss} className="px-3 py-1 rounded-lg bg-white/20">
        {over ? "OK" : "Skip"}
      </button>
    </div>
  );
}
