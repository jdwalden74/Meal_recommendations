import { UserPreferencesData } from "@/lib/datalayer";
import { UserPreferences } from "@/lib/interfaces";
import { getSessionUserId } from "@/lib/session";
import {
  isActivityCalorieCap,
  isActivityCalorieMode,
  isActivityCalorieShare,
  isServingCount,
  isWeeklyWorkoutGoal,
  MAX_ACTIVITY_CALORIE_CAP,
  MAX_ACTIVITY_CALORIE_SHARE,
  MAX_SERVINGS,
  MAX_WEEKLY_WORKOUT_GOAL,
} from "@/lib/validation";

// ─── GET /api/preferences ──────────────────────────────────────────────────────
// Returns the stored preferences for the authenticated user.

export async function GET() {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    const prefsData = new UserPreferencesData();
    const preferences = await prefsData.getPreferences(userId);

    if (!preferences) {
      return Response.json({ error: "No preferences found." }, { status: 404 });
    }

    return Response.json(preferences);
  } catch (err) {
    console.error("[GET /api/preferences]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}

// ─── PUT /api/preferences ──────────────────────────────────────────────────────
// Creates or fully replaces the authenticated user's preferences.
// Body: Omit<UserPreferences, "_id" | "userId" | "updatedAt">

export async function PUT(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400 });
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return Response.json({ errors: ["Body must be a JSON object."] }, { status: 400 });
    }

    // ── Validation ──────────────────────────────────────────────────────────
    const errors: string[] = [];

    if (!Array.isArray(body.dietaryRestrictions)) {
      errors.push("dietaryRestrictions must be an array of strings.");
    }
    if (!Array.isArray(body.allergies)) {
      errors.push("allergies must be an array of strings.");
    }
    if (!Array.isArray(body.dislikedIngredients)) {
      errors.push("dislikedIngredients must be an array of strings.");
    }
    if (!Array.isArray(body.cuisinePreferences)) {
      errors.push("cuisinePreferences must be an array of strings.");
    }
    if (typeof body.caloricTarget !== "number" || body.caloricTarget <= 0) {
      errors.push("caloricTarget must be a positive number.");
    }
    if (
      body.budgetPerWeek !== undefined &&
      (typeof body.budgetPerWeek !== "number" || body.budgetPerWeek < 0)
    ) {
      errors.push("budgetPerWeek must be a non-negative number if provided.");
    }
    if (
      body.maxCookTimeMinutes !== undefined &&
      (typeof body.maxCookTimeMinutes !== "number" || body.maxCookTimeMinutes <= 0)
    ) {
      errors.push("maxCookTimeMinutes must be a positive number if provided.");
    }
    if (body.defaultServings !== undefined && !isServingCount(body.defaultServings)) {
      errors.push(`defaultServings must be a whole number from 1 to ${MAX_SERVINGS} if provided.`);
    }
    if (body.weeklyWorkoutGoal !== undefined && !isWeeklyWorkoutGoal(body.weeklyWorkoutGoal)) {
      errors.push(`weeklyWorkoutGoal must be a whole number from 1 to ${MAX_WEEKLY_WORKOUT_GOAL} if provided.`);
    }
    if (body.activityCalories !== undefined && !isActivityCalorieMode(body.activityCalories)) {
      errors.push('activityCalories must be "off", "show" or "adjust" if provided.');
    }
    if (body.activityCalorieShare !== undefined && !isActivityCalorieShare(body.activityCalorieShare)) {
      errors.push(`activityCalorieShare must be a whole number from 1 to ${MAX_ACTIVITY_CALORIE_SHARE} if provided.`);
    }
    if (body.activityCalorieCap !== undefined && !isActivityCalorieCap(body.activityCalorieCap)) {
      errors.push(`activityCalorieCap must be a whole number from 1 to ${MAX_ACTIVITY_CALORIE_CAP} if provided.`);
    }

    if (errors.length > 0) {
      return Response.json({ errors }, { status: 400 });
    }

    // ── Build payload (only known fields, no injection) ─────────────────────
    const payload: Omit<UserPreferences, "_id" | "userId" | "updatedAt"> = {
      dietaryRestrictions: body.dietaryRestrictions,
      allergies: body.allergies,
      dislikedIngredients: body.dislikedIngredients,
      cuisinePreferences: body.cuisinePreferences,
      caloricTarget: body.caloricTarget,
      ...(body.budgetPerWeek !== undefined && { budgetPerWeek: body.budgetPerWeek }),
      ...(body.maxCookTimeMinutes !== undefined && {
        maxCookTimeMinutes: body.maxCookTimeMinutes,
      }),
      ...(body.defaultServings !== undefined && { defaultServings: body.defaultServings }),
      ...(body.weeklyWorkoutGoal !== undefined && { weeklyWorkoutGoal: body.weeklyWorkoutGoal }),
      ...(body.activityCalories !== undefined && { activityCalories: body.activityCalories }),
      ...(body.activityCalorieShare !== undefined && { activityCalorieShare: body.activityCalorieShare }),
      ...(body.activityCalorieCap !== undefined && { activityCalorieCap: body.activityCalorieCap }),
    };

    const prefsData = new UserPreferencesData();
    const updated = await prefsData.upsertPreferences(userId, payload);

    return Response.json(updated, { status: 200 });
  } catch (err) {
    console.error("[PUT /api/preferences]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}

// ─── PATCH /api/preferences ────────────────────────────────────────────────────
// Changes only defaultServings (the meal chat's set_preference action).
// Body: { defaultServings }. 404 when the user has no preferences yet.

export async function PATCH(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400 });
    }
    if (!isServingCount(body?.defaultServings)) {
      return Response.json(
        { errors: [`defaultServings must be a whole number from 1 to ${MAX_SERVINGS}.`] },
        { status: 400 }
      );
    }

    const updated = await new UserPreferencesData().setDefaultServings(userId, body.defaultServings);
    if (!updated) {
      return Response.json({ error: "No preferences found." }, { status: 404 });
    }

    return Response.json(updated);
  } catch (err) {
    console.error("[PATCH /api/preferences]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}
