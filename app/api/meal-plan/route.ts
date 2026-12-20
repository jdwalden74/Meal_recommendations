import { MealPlanData, RecipeData } from "@/lib/datalayer";
import { MealPlan } from "@/lib/interfaces";
import { linkedRecipeIds, withLinkedRecipes } from "@/lib/mealPlanRecipes";
import { isValidIsoDate, validateDayMeals, withKnownFields } from "@/lib/validation";
import { getSessionUserId } from "@/lib/session";

/** Shows linked meals with their recipe's current name and macros (see lib/mealPlanRecipes). */
async function withRecipes(userId: string, plans: MealPlan[]): Promise<MealPlan[]> {
  const ids = linkedRecipeIds(plans);
  if (ids.length === 0) return plans;
  const recipes = await new RecipeData().getRecipesByIds(userId, ids);
  return plans.map((plan) => withLinkedRecipes(plan, recipes));
}

// ─── GET /api/meal-plan?week=YYYY-MM-DD ────────────────────────────────────────
// Returns the meal plan for the given week start date.
// Omit the `week` param to get all plans for the user.

export async function GET(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      console.warn("[GET /api/meal-plan] No session — returning 401");
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const week = searchParams.get("week");

    const mealPlanData = new MealPlanData();

    // No week param → return all plans (e.g. for a history view)
    if (!week) {
      const plans = await mealPlanData.getUserMealPlans(userId);
      return Response.json(await withRecipes(userId, plans));
    }

    if (!isValidIsoDate(week)) {
      return Response.json(
        { error: "Query param 'week' must be a valid ISO date (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const plan = await mealPlanData.getMealPlan(userId, week);
    if (!plan) {
      return Response.json(
        { error: `No meal plan found for week starting ${week}.` },
        { status: 404 }
      );
    }

    const [linkedPlan] = await withRecipes(userId, [plan]);
    return Response.json(linkedPlan);
  } catch (err) {
    console.error("[GET /api/meal-plan]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}

// ─── POST /api/meal-plan ───────────────────────────────────────────────────────
// Creates a new meal plan for a week.
// Body: { weekStartDate: string; days: DayMeals[] }

export async function POST(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      console.warn("[POST /api/meal-plan] No session — returning 401");
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400 });
    }
    const { weekStartDate, days } = body ?? {};

    // ── Validation ──────────────────────────────────────────────────────────
    if (!isValidIsoDate(weekStartDate)) {
      return Response.json(
        { error: "weekStartDate must be a valid ISO date string (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    if (!Array.isArray(days) || days.length === 0) {
      return Response.json(
        { error: "days must be a non-empty array." },
        { status: 400 }
      );
    }

    const invalidDays = days
      .map((d, i) => (validateDayMeals(d) ? null : i))
      .filter((i) => i !== null);

    if (invalidDays.length > 0) {
      console.warn("[POST /api/meal-plan] Validation failed at day indices:", invalidDays, JSON.stringify(days[invalidDays[0] as number]));
      return Response.json(
        { error: `Invalid day entries at index: ${invalidDays.join(", ")}.` },
        { status: 400 }
      );
    }

    // ── Duplicate check ─────────────────────────────────────────────────────
    const mealPlanData = new MealPlanData();
    const existing = await mealPlanData.getMealPlan(userId, weekStartDate);
    if (existing) {
      return Response.json(
        {
          error: `A meal plan for week ${weekStartDate} already exists. Use PUT to update it.`,
        },
        { status: 409 }
      );
    }

    const result = await mealPlanData.createMealPlan({ userId, weekStartDate, days: days.map(withKnownFields) });
    return Response.json({ insertedId: result.insertedId }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/meal-plan]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}

// ─── PUT /api/meal-plan ────────────────────────────────────────────────────────
// Replaces the days array of an existing meal plan.
// Primarily called when the LLM produces structured output modifying the plan.
// Body: { weekStartDate: string; days: DayMeals[] }

export async function PUT(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      console.warn("[PUT /api/meal-plan] No session — returning 401");
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400 });
    }
    const { weekStartDate, days } = body ?? {};

    // ── Validation ──────────────────────────────────────────────────────────
    if (!isValidIsoDate(weekStartDate)) {
      return Response.json(
        { error: "weekStartDate must be a valid ISO date string (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    if (!Array.isArray(days) || days.length === 0) {
      return Response.json(
        { error: "days must be a non-empty array." },
        { status: 400 }
      );
    }

    const invalidDays = days
      .map((d, i) => (validateDayMeals(d) ? null : i))
      .filter((i) => i !== null);

    if (invalidDays.length > 0) {
      console.warn("[PUT /api/meal-plan] Validation failed at day indices:", invalidDays, JSON.stringify(days[invalidDays[0] as number]));
      return Response.json(
        { error: `Invalid day entries at index: ${invalidDays.join(", ")}.` },
        { status: 400 }
      );
    }

    // ── Update ──────────────────────────────────────────────────────────────
    const mealPlanData = new MealPlanData();
    const updated = await mealPlanData.updateMealPlanDays(userId, weekStartDate, days.map(withKnownFields));

    if (!updated) {
      return Response.json(
        { error: `No meal plan found for week ${weekStartDate}.` },
        { status: 404 }
      );
    }

    return Response.json(updated);
  } catch (err) {
    console.error("[PUT /api/meal-plan]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}

// ─── PATCH /api/meal-plan ──────────────────────────────────────────────────────
// Insert or replace a single day within a week's plan.
// Primarily for LLM-driven updates where only one day changes at a time.
// Body: { weekStartDate: string; day: DayMeals }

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
    const { weekStartDate, day } = body ?? {};

    if (!isValidIsoDate(weekStartDate)) {
      return Response.json(
        { error: "weekStartDate must be a valid ISO date string (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    if (!validateDayMeals(day)) {
      return Response.json({ error: "Invalid day entry." }, { status: 400 });
    }

    const mealPlanData = new MealPlanData();
    const result = await mealPlanData.upsertDay(userId, weekStartDate, withKnownFields(day));
    return Response.json(result, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/meal-plan]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}
