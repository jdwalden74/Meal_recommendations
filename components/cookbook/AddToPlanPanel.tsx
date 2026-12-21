"use client";
import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { CalendarPlus, X } from "lucide-react";
import { MealType } from "@/lib/interfaces";
import { recipePlacement } from "@/lib/mealPlanRecipes";
import { VALID_MEAL_TYPES } from "@/lib/validation";

interface AddToPlanPanelProps {
  recipeId: string;
  recipeTitle: string;
  onClose: () => void;
}

type SaveState = "idle" | "saving" | "added" | "failed";

export function AddToPlanPanel({ recipeId, recipeTitle, onClose }: AddToPlanPanelProps) {
  const [date, setDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [mealType, setMealType] = useState<MealType>("dinner");
  const [saveState, setSaveState] = useState<SaveState>("idle");

  async function addToPlan() {
    setSaveState("saving");
    const res = await fetch("/api/meal-plan/recipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(recipePlacement(recipeId, date, mealType)),
    }).catch(() => null);
    setSaveState(res?.ok ? "added" : "failed");
  }

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-sm bg-white dark:bg-slate-950 shadow-xl border-l border-slate-100 dark:border-slate-800 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <CalendarPlus className="w-5 h-5 text-emerald-500" />
          <h2 className="font-semibold text-slate-900 dark:text-white">Add to meal plan</h2>
        </div>
        <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
          <X className="w-5 h-5 text-slate-500" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          &ldquo;{recipeTitle}&rdquo; replaces whatever is planned for that meal.
        </p>
        <label className="flex flex-col gap-1 text-sm text-slate-700 dark:text-slate-300">
          Day
          <input
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setSaveState("idle");
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-700 dark:text-slate-300">
          Meal
          <select
            value={mealType}
            onChange={(e) => {
              setMealType(e.target.value as MealType);
              setSaveState("idle");
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-3 py-2 capitalize"
          >
            {VALID_MEAL_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>

        {saveState === "added" && (
          <p className="text-sm text-emerald-600 dark:text-emerald-400">
            Added. <Link href="/calendar" className="underline">Open the calendar</Link>
          </p>
        )}
        {saveState === "failed" && (
          <p className="text-sm text-red-500">Couldn&rsquo;t add it to your plan. Please try again.</p>
        )}
      </div>

      <div className="p-4 border-t border-slate-100 dark:border-slate-800">
        <button
          onClick={addToPlan}
          disabled={!date || saveState === "saving"}
          className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition-colors disabled:opacity-60"
        >
          {saveState === "saving" ? "Adding…" : "Add to plan"}
        </button>
      </div>
    </div>
  );
}
