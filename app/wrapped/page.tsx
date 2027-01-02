import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { previousRange } from "@/lib/stats/dateRange";
import { RANGE_PRESETS, wrappedRange } from "@/lib/stats/rangePresets";
import { userStats } from "@/lib/stats/userStats";
import type { DateRange } from "@/lib/stats/types";
import { buildStory } from "@/lib/stats/wrappedScript";
import { WrappedStory } from "@/components/wrapped/WrappedStory";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata = { title: "Wrapped – NutriPlan" };

type Search = { preset?: string; from?: string; to?: string };

/** Wrapped (docs/design/wrapped.md §6): the story for a preset or custom range, vs. the period before. */
export default async function WrappedPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");

  const params = await searchParams;
  const asked = wrappedRange(params);
  const preset = typeof asked === "string" ? undefined : asked.preset;
  const story =
    typeof asked === "string" ? (
      <p role="alert" className="text-red-600">{asked}</p>
    ) : (
      // Keyed by range so switching range starts the new story at its first card
      <WrappedStory key={rangeKey(asked.range)} cards={await storyFor(session.user.email, asked.range)} />
    );

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-5">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Wrapped</h1>
        <nav aria-label="Range" className="flex flex-wrap gap-2">
          {RANGE_PRESETS.map(({ id, label }) => (
            <Link
              key={id}
              href={`/wrapped?preset=${id}`}
              aria-current={preset === id ? "page" : undefined}
              className="px-3 py-1.5 rounded-full text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 aria-[current=page]:bg-emerald-600 aria-[current=page]:text-white"
            >
              {label}
            </Link>
          ))}
        </nav>
        <form key={preset ?? "custom"} action="/wrapped" className="flex flex-wrap items-end gap-2 text-sm text-slate-700 dark:text-slate-200">
          <label className="flex flex-col">
            From
            <input type="date" name="from" defaultValue={params.from} required className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 dark:bg-slate-900" />
          </label>
          <label className="flex flex-col">
            To
            <input type="date" name="to" defaultValue={params.to} required className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 dark:bg-slate-900" />
          </label>
          <button className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Show</button>
        </form>
        {story}
      </div>
    </main>
  );
}

async function storyFor(userId: string, range: DateRange) {
  const [current, previous] = await userStats(userId, [range, previousRange(range)]);
  return buildStory(current.stats, previous.stats);
}

const rangeKey = ({ from, to }: DateRange) => `${from}:${to}`;
