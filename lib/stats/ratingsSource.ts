import { MealRatingData } from "@/lib/datalayer";
import type { MealRating, MealType } from "@/lib/interfaces";
import { mealNameKey } from "@/lib/stats/mealName";
import type { Stat, StatValue, StatsContext, StatsDataSource } from "@/lib/stats/types";

// Rating stats for Wrapped (docs/design/wrapped.md §3). A rating is upserted per meal id, so a
// meal planned on several days can be rated several times; ratings are matched to meals by name.

const SOURCE_ID = "ratings";
const STARS = [5, 4, 3, 2, 1];
const HIDDEN_GEM_STARS = 5;

type TypedRating = MealRating & { mealType: MealType };

interface MealRatings {
  label: string; // the name as first written
  ratings: MealRating[];
}

export const ratingsSource: StatsDataSource<MealRating> = {
  id: SOURCE_ID,
  label: "Ratings",
  load: ({ userId, range }: StatsContext) => new MealRatingData().getRatingsInRange(userId, range.from, range.to),
  compute: computeRatingStats,
};

/** The rating stats for `ratings`; none when there are no ratings. */
export function computeRatingStats(ratings: MealRating[]): Stat[] {
  if (ratings.length === 0) return [];

  const stat = (id: string, title: string, value: StatValue, sampleSize: number): Stat => ({
    id: `${SOURCE_ID}.${id}`,
    sourceId: SOURCE_ID,
    title,
    value,
    sampleSize,
  });
  const meals = ratingsByMeal(ratings);
  const favourite = meals.reduce((best, meal) => (isBetter(meal, best) ? meal : best));
  const distribution = STARS.map((stars) => ({
    label: String(stars),
    value: ratings.filter((rating) => rating.rating === stars).length,
  }));

  const stats = [
    stat("count", "Meals rated", { kind: "number", value: ratings.length, unit: "ratings" }, ratings.length),
    stat("average", "Average rating", { kind: "number", value: averageStars(ratings), unit: "stars" }, ratings.length),
    stat("distribution", "Ratings by stars", { kind: "ranking", items: distribution }, ratings.length),
    stat("favourite", "Favourite meal", { kind: "text", value: favourite.label }, favourite.ratings.length),
  ];

  const gems = meals.filter((meal) => meal.ratings.length === 1 && meal.ratings[0].rating === HIDDEN_GEM_STARS);
  if (gems.length > 0) {
    const latest = gems.reduce((a, b) => (b.ratings[0].ratedAt > a.ratings[0].ratedAt ? b : a));
    stats.push(stat("hiddenGem", "Hidden gem: 5 stars, rated once", { kind: "text", value: latest.label }, 1));
  }

  const typed = ratings.filter((rating): rating is TypedRating => rating.mealType !== undefined);
  if (typed.length > 0) {
    const items = averageByMealType(typed);
    stats.push(stat("averageByMealType", "Average rating by meal", { kind: "ranking", items }, typed.length));
  }
  return stats;
}

/** Ratings grouped by meal name (case and spacing ignored), in first-rated order (`ratings` come oldest first). */
function ratingsByMeal(ratings: MealRating[]): MealRatings[] {
  const meals = new Map<string, MealRatings>();
  for (const rating of ratings) {
    const key = mealNameKey(rating.mealName);
    const meal = meals.get(key) ?? { label: rating.mealName.trim(), ratings: [] };
    meal.ratings.push(rating);
    meals.set(key, meal);
  }
  return [...meals.values()];
}

/** Higher average rating wins; on a tie, the meal rated more often. */
function isBetter(meal: MealRatings, than: MealRatings): boolean {
  const difference = mean(meal.ratings) - mean(than.ratings);
  return difference > 0 || (difference === 0 && meal.ratings.length > than.ratings.length);
}

/** Average rating per meal type, highest first, from ratings that recorded a type (newer ones). */
function averageByMealType(typed: TypedRating[]): { label: MealType; value: number }[] {
  const byType = new Map<MealType, MealRating[]>();
  for (const rating of typed) byType.set(rating.mealType, [...(byType.get(rating.mealType) ?? []), rating]);
  return [...byType]
    .map(([label, ofType]) => ({ label, value: averageStars(ofType) }))
    .sort((a, b) => b.value - a.value);
}

/** The mean rating to one decimal place, for display. */
function averageStars(ratings: MealRating[]): number {
  return Math.round(mean(ratings) * 10) / 10;
}

function mean(ratings: MealRating[]): number {
  return ratings.reduce((sum, rating) => sum + rating.rating, 0) / ratings.length;
}
