import type { Stat, StatsContext, StatsDataSource } from "@/lib/stats/types";

const sources: StatsDataSource<unknown>[] = [];

/** Adds a source to every later computeStats call. Ids must be unique. */
export function registerSource<TRecord>(source: StatsDataSource<TRecord>): void {
  if (sources.some((registered) => registered.id === source.id)) {
    throw new Error(`Stats source "${source.id}" is already registered`);
  }
  sources.push(source);
}

/**
 * Every registered source's stats for `ctx`, in registration order, or only those of the sources
 * whose ids are in `only`. A source that fails is logged and left out, so it can't blank the rest.
 */
export async function computeStats(ctx: StatsContext, only?: string[]): Promise<Stat[]> {
  const chosen = only ? sources.filter((source) => only.includes(source.id)) : sources;
  const perSource = await Promise.all(chosen.map((source) => statsFrom(source, ctx)));
  return perSource.flat();
}

async function statsFrom(source: StatsDataSource<unknown>, ctx: StatsContext): Promise<Stat[]> {
  try {
    return source.compute(await source.load(ctx), ctx);
  } catch (err) {
    console.error(`[stats] source "${source.id}" failed`, err);
    return [];
  }
}
