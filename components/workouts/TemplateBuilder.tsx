"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { ExerciseSearchSheet } from "@/components/workouts/ExerciseSearchSheet";
import {
  addDraftExercise,
  moveDraftExercise,
  toTemplateBody,
  type DraftExercise,
} from "@/lib/workouts/templateDraft";

interface TemplateBuilderProps {
  templateId?: string; // absent for a new template
  initialName: string;
  initialExercises: DraftExercise[];
}

const fieldClass =
  "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-slate-900 dark:text-white";
const iconButtonClass = "p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30";

/** Create or edit a workout template: name, then exercises in order with their targets (design §5.2). */
export function TemplateBuilder({ templateId, initialName, initialExercises }: TemplateBuilderProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [exercises, setExercises] = useState(initialExercises);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateExercise(index: number, changes: Partial<DraftExercise>) {
    setExercises(exercises.map((exercise, i) => (i === index ? { ...exercise, ...changes } : exercise)));
  }

  async function send(method: string, url: string, body?: object) {
    setSaving(true);
    setError(null);
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    }).catch(() => null);
    if (res?.ok) {
      router.push("/workouts");
      router.refresh();
      return;
    }
    const message = await res?.json().then((json) => json.error).catch(() => null);
    setError(message ?? "Couldn't save. Check your connection and try again.");
    setSaving(false);
  }

  const save = () =>
    templateId
      ? send("PUT", `/api/workouts/templates/${templateId}`, toTemplateBody(name, exercises))
      : send("POST", "/api/workouts/templates", toTemplateBody(name, exercises));

  function remove() {
    if (templateId && confirm(`Delete "${initialName}"? Past workouts are kept.`)) {
      send("DELETE", `/api/workouts/templates/${templateId}`);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-4">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Template name, e.g. Push day"
          aria-label="Template name"
          className={`${fieldClass} text-xl font-bold`}
        />

        <ol className="space-y-3">
          {exercises.map((exercise, index) => (
            <li
              key={`${exercise.exerciseSlug}-${index}`}
              className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-100 dark:border-slate-800"
            >
              <div className="flex items-center gap-1">
                <span className="flex-1 font-semibold text-slate-900 dark:text-white">{exercise.exerciseName}</span>
                <button onClick={() => setExercises(moveDraftExercise(exercises, index, -1))} disabled={index === 0} aria-label="Move up" className={iconButtonClass}>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button onClick={() => setExercises(moveDraftExercise(exercises, index, 1))} disabled={index === exercises.length - 1} aria-label="Move down" className={iconButtonClass}>
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button onClick={() => setExercises(exercises.filter((_, i) => i !== index))} aria-label="Remove" className={iconButtonClass}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-2 text-xs text-slate-500">
                <label>
                  Sets
                  <input type="number" min={1} max={20} value={exercise.targetSets || ""} onChange={(e) => updateExercise(index, { targetSets: e.target.valueAsNumber })} className={fieldClass} />
                </label>
                <label>
                  Reps
                  <input value={exercise.targetReps ?? ""} onChange={(e) => updateExercise(index, { targetReps: e.target.value })} placeholder="8-12" className={fieldClass} />
                </label>
                <label>
                  Rest (s)
                  <input type="number" min={0} max={600} step={15} value={exercise.restSeconds ?? ""} onChange={(e) => updateExercise(index, { restSeconds: e.target.value === "" ? undefined : e.target.valueAsNumber })} className={fieldClass} />
                </label>
              </div>
            </li>
          ))}
        </ol>

        <button
          onClick={() => setSearching(true)}
          className="w-full flex items-center justify-center gap-2 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl py-3 text-slate-600 dark:text-slate-300"
        >
          <Plus className="w-4 h-4" />
          Add exercise
        </button>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex gap-2">
          <button onClick={save} disabled={saving} className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-semibold py-3 rounded-xl">
            {saving ? "Saving…" : "Save template"}
          </button>
          {templateId && (
            <button onClick={remove} disabled={saving} aria-label="Delete template" className="px-4 rounded-xl border border-red-200 text-red-600">
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {searching && (
        <ExerciseSearchSheet
          onClose={() => setSearching(false)}
          onPick={(exercise) => {
            setExercises(addDraftExercise(exercises, exercise));
            setSearching(false);
          }}
        />
      )}
    </main>
  );
}
