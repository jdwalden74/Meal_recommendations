import type { ActivityCalorieMode, UserPreferences } from "@/lib/interfaces";

// The calorie target adjustment setting (docs/research/fitness-integrations.md, decision 2): a
// per-user choice, never automatic. Defaults apply when a field is unset.

export const DEFAULT_ACTIVITY_CALORIE_MODE: ActivityCalorieMode = "show";
export const DEFAULT_ACTIVITY_CALORIE_SHARE = 50; // percent, the TODO item's example
export const DEFAULT_ACTIVITY_CALORIE_CAP = 500; // kcal

export interface ActivityCalorieSetting {
  mode: ActivityCalorieMode;
  share: number; // percent of active calories added in "adjust" mode
  cap: number; // most kcal added to one day
}

type ActivityPreferences = Pick<UserPreferences, "activityCalories" | "activityCalorieShare" | "activityCalorieCap">;

/** The user's setting with defaults filled in; the default mode when there are no preferences. */
export function activityCalorieSetting(preferences: ActivityPreferences | null): ActivityCalorieSetting {
  return {
    mode: preferences?.activityCalories ?? DEFAULT_ACTIVITY_CALORIE_MODE,
    share: preferences?.activityCalorieShare ?? DEFAULT_ACTIVITY_CALORIE_SHARE,
    cap: preferences?.activityCalorieCap ?? DEFAULT_ACTIVITY_CALORIE_CAP,
  };
}

/** A day's target in "adjust" mode: the base target plus `share`% of its active calories, at most `cap`. */
export function adjustedCalorieTarget(
  target: number,
  activeCalories: number,
  { share, cap }: Pick<ActivityCalorieSetting, "share" | "cap">
): number {
  return target + Math.min(Math.round((activeCalories * share) / 100), cap);
}
