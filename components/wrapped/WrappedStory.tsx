"use client";

import { useCallback, useEffect, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import { cardImageFile, downloadFile } from "@/components/wrapped/cardImageFile";
import { shareOrDownload } from "@/lib/stats/cardImage";
import { describeChange, describeValue } from "@/lib/stats/wrappedFormat";
import type { WrappedCard, WrappedStat } from "@/lib/stats/wrappedScript";

/**
 * Wrapped's cards one at a time: Back / Next buttons or the arrow keys, progress bars on top.
 * With the OS's reduced-motion setting on, cards fade in without sliding. Each card can be shared
 * as an image.
 */
export function WrappedStory({ cards }: { cards: WrappedCard[] }) {
  const [index, setIndex] = useState(0);
  const [shareFailedFor, setShareFailedFor] = useState<string | null>(null); // the card whose sharing failed
  const go = useCallback((step: number) => setIndex((i) => Math.min(Math.max(i + step, 0), cards.length - 1)), [cards.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return; // arrows move within the date fields
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  if (cards.length === 0) {
    return <p className="text-slate-500 dark:text-slate-400">Not enough data in this range for a story yet. Try a longer range.</p>;
  }
  const card = cards[index];
  const firstNutrition = cards.findIndex((c) => c.section === "nutrition");
  const share = async () => {
    setShareFailedFor(null);
    try {
      await shareOrDownload(await cardImageFile(card), downloadFile);
    } catch {
      setShareFailedFor(card.id);
    }
  };

  return (
    <section aria-label="Your Wrapped" className="max-w-sm mx-auto space-y-3">
      <div className="flex gap-1" aria-hidden>
        {cards.map((c, i) => (
          <span key={c.id} className={`h-1 flex-1 rounded-full ${i <= index ? "bg-emerald-500" : "bg-slate-200 dark:bg-slate-700"}`} />
        ))}
      </div>
      <MotionConfig reducedMotion="user">
        <div aria-live="polite">
          <motion.div
            key={card.id}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            className="min-h-96 rounded-2xl bg-gradient-to-br from-emerald-600 to-slate-900 p-6 text-white space-y-5"
          >
            {index === firstNutrition && <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">Nutrition</p>}
            <h2 className="text-2xl font-bold">{card.title}</h2>
            {card.stats.map((shown) => (
              <StatView key={shown.stat.id} {...shown} />
            ))}
          </motion.div>
        </div>
      </MotionConfig>
      <button onClick={share} className="w-full py-2 rounded-lg border border-emerald-600 text-emerald-600 font-semibold">
        Share this card
      </button>
      {shareFailedFor === card.id && <p role="alert" className="text-sm text-red-600">Couldn&apos;t share this card. Please try again.</p>}
      <div className="flex justify-between">
        <button onClick={() => go(-1)} disabled={index === 0} className="px-4 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40">
          Back
        </button>
        <span className="py-2 text-sm text-slate-500 dark:text-slate-400">
          {index + 1} of {cards.length}
        </span>
        <button onClick={() => go(1)} disabled={index === cards.length - 1} className="px-4 py-2 rounded-lg font-semibold text-emerald-600 disabled:opacity-40">
          Next
        </button>
      </div>
    </section>
  );
}

function StatView({ stat, change }: WrappedStat) {
  const { value } = stat;
  return (
    <div>
      <p className="text-sm text-emerald-100">{stat.title}</p>
      {value.kind === "ranking" ? (
        <ol className="mt-1 space-y-1">
          {value.items.map((item) => (
            <li key={item.label} className="flex justify-between gap-4 font-semibold">
              <span>{item.label}</span>
              <span>{item.value.toLocaleString("en-US")}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-3xl font-bold">{describeValue(value)}</p>
      )}
      {change !== undefined && value.kind === "number" && <p className="text-sm text-emerald-100">{describeChange(change, value.unit)}</p>}
    </div>
  );
}
