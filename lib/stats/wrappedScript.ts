import type { Stat } from "@/lib/stats/types";

// The Wrapped story (docs/design/wrapped.md §6, decisions 3 and 4): a fixed script of cards, fun
// ones first and then nutrition, each showing a few stats and how they compare with the previous
// period. Cards without enough data are skipped, so a thin month still makes a sensible story.

export const MIN_SAMPLE_SIZE = 3; // a card needs its lead stat computed from at least this many records

export type WrappedSection = "fun" | "nutrition";

interface ScriptCard {
  id: string;
  title: string;
  section: WrappedSection;
  statIds: string[]; // the first is the lead stat: the card is shown only when it has enough data
  needsPrevious?: boolean; // only meaningful next to a previous period with data for the lead stat's source
}

export const WRAPPED_SCRIPT: ScriptCard[] = [
  { id: "intro", title: "Your meals", section: "fun", statIds: ["meals.daysEaten", "meals.mealsEaten"] },
  { id: "topMeals", title: "Your go-to meals", section: "fun", statIds: ["meals.topMeals"] },
  { id: "newMeals", title: "Something new", section: "fun", statIds: ["meals.newMeals", "meals.distinctMeals"], needsPrevious: true },
  { id: "streak", title: "On a roll", section: "fun", statIds: ["meals.longestFullStreak"] },
  { id: "ratings", title: "Your favourite", section: "fun", statIds: ["ratings.favourite", "ratings.average", "ratings.count"] },
  { id: "cookbook", title: "Your cookbook", section: "fun", statIds: ["cookbook.recipesAdded", "cookbook.favourites"] },
  { id: "workouts", title: "In the gym", section: "fun", statIds: ["workouts.sessions", "workouts.totalVolume", "workouts.longestStreak"] },
  { id: "prs", title: "Getting stronger", section: "fun", statIds: ["workouts.prs"] },
  { id: "steps", title: "On your feet", section: "fun", statIds: ["activity.totalSteps", "activity.bestStepsDay"] },
  { id: "calories", title: "Calories", section: "nutrition", statIds: ["meals.avgCalories", "meals.daysOnTarget"] },
  { id: "macros", title: "Macros", section: "nutrition", statIds: ["meals.avgProtein", "meals.avgCarbs", "meals.avgFat"] },
  { id: "protein", title: "Protein hero", section: "nutrition", statIds: ["meals.highestProteinDay"] },
  { id: "mealSplit", title: "Breakfast, lunch or dinner?", section: "nutrition", statIds: ["meals.caloriesByMealType", "meals.snacks"] },
  { id: "extremes", title: "Highs and lows", section: "nutrition", statIds: ["meals.biggestMeal", "meals.lightestWeek"] },
];

export interface WrappedStat {
  stat: Stat;
  change?: number; // this number stat minus the previous period's, when both exist
}

export interface WrappedCard {
  id: string;
  title: string;
  section: WrappedSection;
  stats: WrappedStat[];
}

/** The cards to show for `stats`, in script order, compared with `previous` when given. */
export function buildStory(stats: Stat[], previous: Stat[] = []): WrappedCard[] {
  const byId = new Map(stats.map((stat) => [stat.id, stat]));
  const previousById = new Map(previous.map((stat) => [stat.id, stat]));
  const previousSources = new Set(previous.map((stat) => stat.sourceId));

  return WRAPPED_SCRIPT.flatMap(({ id, title, section, statIds, needsPrevious }) => {
    const lead = byId.get(statIds[0]);
    if (!lead || lead.sampleSize < MIN_SAMPLE_SIZE) return [];
    if (needsPrevious && !previousSources.has(lead.sourceId)) return [];

    const shown = statIds.flatMap((statId) => byId.get(statId) ?? []);
    return [{ id, title, section, stats: shown.map((stat) => compared(stat, previousById.get(stat.id))) }];
  });
}

function compared(stat: Stat, previous: Stat | undefined): WrappedStat {
  if (stat.value.kind !== "number" || previous?.value.kind !== "number") return { stat };
  return { stat, change: stat.value.value - previous.value.value };
}
