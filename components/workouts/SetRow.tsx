import { Check, Minus, Plus, X } from "lucide-react";
import { clsx } from "clsx";
import type { WorkoutSet } from "@/lib/interfaces";
import { displayWeight, stepReps, stepWeight, toggleSet, unitOf, withWeight } from "@/lib/workouts/sessionSets";

interface SetRowProps {
  set: WorkoutSet;
  number: number;
  last: WorkoutSet | undefined; // the same set last time, if there was one
  onChange: (set: WorkoutSet) => void;
  onRemove: () => void;
}

const stepperClass = "p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800";
const numberClass =
  "w-14 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 text-slate-900 dark:text-white";

function describeSet(set: WorkoutSet | undefined): string {
  if (!set) return "–";
  const weight = displayWeight(set);
  return weight === undefined ? `${set.reps ?? 0} reps` : `${weight} ${unitOf(set)} × ${set.reps ?? 0}`;
}

/** One set on the session screen: weight and reps steppers, complete, remove. */
export function SetRow({ set, number, last, onChange, onRemove }: SetRowProps) {
  const label = `Set ${number}`;
  return (
    <li className={clsx(set.completed && "opacity-60")}>
      <p className="text-xs text-slate-500">
        {label} · last {describeSet(last)}
      </p>
      <div className="flex items-center gap-1 mt-1">
        <button onClick={() => onChange(stepWeight(set, -1))} aria-label={`${label} less weight`} className={stepperClass}>
          <Minus className="w-4 h-4" />
        </button>
        <input
          type="number"
          inputMode="decimal"
          aria-label={`${label} weight`}
          value={displayWeight(set) ?? ""}
          onChange={(e) => onChange(withWeight(set, e.target.value === "" ? undefined : e.target.valueAsNumber))}
          className={numberClass}
        />
        <button onClick={() => onChange(stepWeight(set, 1))} aria-label={`${label} more weight`} className={stepperClass}>
          <Plus className="w-4 h-4" />
        </button>
        <span className="text-xs text-slate-500 w-5">{unitOf(set)}</span>
        <button onClick={() => onChange(stepReps(set, -1))} aria-label={`${label} fewer reps`} className={stepperClass}>
          <Minus className="w-4 h-4" />
        </button>
        <output aria-label={`${label} reps`} className="w-8 text-center text-slate-900 dark:text-white">
          {set.reps ?? 0}
        </output>
        <button onClick={() => onChange(stepReps(set, 1))} aria-label={`${label} more reps`} className={stepperClass}>
          <Plus className="w-4 h-4" />
        </button>
        <button
          onClick={() => onChange(toggleSet(set, new Date()))}
          aria-label={`${label} done`}
          aria-pressed={set.completed}
          className={clsx("ml-auto p-2 rounded-lg", set.completed ? "bg-emerald-500 text-white" : "bg-slate-100 dark:bg-slate-800")}
        >
          <Check className="w-5 h-5" />
        </button>
        <button onClick={onRemove} aria-label={`Remove ${label.toLowerCase()}`} className="p-2 text-slate-400">
          <X className="w-4 h-4" />
        </button>
      </div>
    </li>
  );
}
