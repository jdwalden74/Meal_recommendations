import { activityCalorieSetting, adjustedCalorieTarget } from "@/lib/activity/calorieAdjustment";
import { activeDays, type ActivityDay } from "@/lib/activity/dailyActivity";
import type { DailyActivity, MealPlan, UserPreferences } from "@/lib/interfaces";
import type { RecommendedFood } from "@/lib/ml";
import { US_UNITS } from "@/lib/validation";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ─── System-prompt builder ─────────────────────────────────────────────────────

const ACTION_SCHEMA = `
Whenever the user asks you to plan, suggest, create, add, change, or remove meals — including
requests like "make a plan for X", "suggest meals for Y", "what should I eat on Z", or "plan my
week" — you MUST append one <meal_action> block per meal slot AFTER all human-readable text.

Only skip <meal_action> blocks when the user is asking a general question (e.g. "what's a good
protein source?") and has NOT asked for specific meals on specific dates.

For a single meal output 1 block. For a full day (breakfast + lunch + dinner) output 3 blocks.
For a full week of 3 meals per day output up to 21 blocks. Each block must target exactly one meal
slot on one date.

Set-meal format (add or replace a meal slot):
<meal_action>
{
  "action": "set_meal",
  "date": "YYYY-MM-DD",
  "meal": {
    "id": "PLACEHOLDER_ID",
    "name": "<meal name>",
    "type": "breakfast" | "lunch" | "dinner" | "snack",
    "time": "<e.g. 8:00 AM>",
    "image": "",
    "description": "<short description>",
    "nutrition": {
      "calories": <number>,
      "protein": <grams>,
      "carbs": <grams>,
      "fat": <grams>
    },
    "ingredients": [{ "name": "<ingredient>", "amount": <number > 0>, "unit": "<unit>" }],
    "cuisine": "<optional, e.g. Italian>",
    "servings": <optional whole number 1–12>
  }
}
</meal_action>

Clear-meal format (remove a meal slot):
<meal_action>
{
  "action": "clear_meal",
  "date": "YYYY-MM-DD",
  "mealType": "breakfast" | "lunch" | "dinner" | "snack"
}
</meal_action>

Set-preference format (change how many servings recipes are made for, from now on):
<meal_action>
{
  "action": "set_preference",
  "defaultServings": <whole number 1–12>
}
</meal_action>

Rules:
- Output one <meal_action> block PER meal being added, modified, or removed.
- Always respect the user's dietary restrictions, allergies, and preferences.
- Use ISO date format YYYY-MM-DD for the date field. Never use relative date strings.
- Ingredients: list every ingredient with its amount for the meal's servings. "unit" must be one of
  ${US_UNITS.filter((unit) => unit !== "").join(", ")}, or "" for a count (e.g. 2 eggs).
- Servings: when the user gives a number of people for one meal only (e.g. "make Friday's dinner
  for 4"), set "servings" on that meal. When they say it applies from now on (e.g. "I'm cooking for
  2 from now on"), output one set_preference block instead. Otherwise leave "servings" out.
- If the user asks what meals you'd suggest or what they'd like, generate specific meal recommendations with full <meal_action> blocks. Do not respond with empty category headers like "Breakfast:", "Lunch:", "Dinner:" followed by nothing — every meal you mention must have a name, description, and complete nutrition data.
`.trim();

function summarizePlans(plans: MealPlan[], today: string): string {
  const todayMs = new Date(today + "T00:00:00Z").getTime();
  const cap14Date = new Date(todayMs + 14 * 86400000).toISOString().split("T")[0];
  const next7Date = new Date(todayMs + 7 * 86400000).toISOString().split("T")[0];

  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const lines: string[] = [];
  let dayCount = 0;

  const sortedPlans = [...plans].sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate));

  for (const plan of sortedPlans) {
    if (dayCount >= 14) break;
    const sortedDays = [...plan.days].sort((a, b) => a.date.localeCompare(b.date));
    const weekLines: string[] = [];

    for (const day of sortedDays) {
      if (dayCount >= 14) break;
      if (day.date < today || day.date > cap14Date) continue;

      const hasMeals = day.meals.length > 0;
      const withinNext7 = day.date <= next7Date;
      if (!hasMeals && !withinNext7) continue;

      const d = new Date(day.date + "T00:00:00Z");
      const label = `${DAY_NAMES[d.getUTCDay()]} ${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCDate()}`;

      if (!hasMeals) {
        weekLines.push(`- ${label}: no meals planned`);
      } else {
        const fmt = (type: string) => {
          const m = day.meals.find((x) => x.type === type);
          return m ? `${m.name} (${m.nutrition.calories} kcal)` : "none";
        };
        weekLines.push(
          `- ${label}: Breakfast: ${fmt("breakfast")} | Lunch: ${fmt("lunch")} | Dinner: ${fmt("dinner")}`
        );
      }
      dayCount++;
    }

    if (weekLines.length > 0) {
      lines.push(`Week of ${plan.weekStartDate}:`);
      lines.push(...weekLines);
    }
  }

  return lines.join("\n");
}

const formatCount = (value: number) => Math.round(value).toLocaleString("en-US");

/** One short line per day, e.g. "Thu: 8,412 steps, 520 active kcal; strength 50 min". */
function activityLine({ date, steps, activeCalories, workouts }: ActivityDay): string {
  const weekday = DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()].slice(0, 3);
  const totals = [
    steps > 0 ? `${formatCount(steps)} steps` : "",
    activeCalories > 0 ? `${formatCount(activeCalories)} active kcal` : "",
  ];
  const workoutList = workouts.map((workout) => `${workout.type} ${Math.round(workout.durationMinutes)} min`).join(", ");
  const parts = [totals.filter(Boolean).join(", "), workoutList].filter(Boolean);
  return `- ${weekday}: ${parts.join("; ")}`;
}

/** The recent-activity lines for the user's activityCalories setting; none when off or nothing was recorded. */
function activitySection(preferences: UserPreferences | null, recentActivity: DailyActivity[]): string[] {
  const setting = activityCalorieSetting(preferences);
  const days = setting.mode === "off" ? [] : activeDays(recentActivity);
  if (days.length === 0) return [];

  if (setting.mode === "adjust" && preferences) {
    const { caloricTarget } = preferences;
    const dayLine = (day: ActivityDay) =>
      day.activeCalories > 0
        ? `${activityLine(day)} → target that day: ${formatCount(adjustedCalorieTarget(caloricTarget, day.activeCalories, setting))} kcal`
        : activityLine(day);
    return [
      "## Recent Activity (adjusts the caloric target)",
      `From the user's fitness tracker. The user chose to raise a day's caloric target by ${setting.share}% ` +
        `of that day's active calories, at most ${setting.cap} kcal. A day listed with a target uses it; ` +
        "every other day uses the daily caloric target above.",
      ...days.map(dayLine),
      "",
    ];
  }
  return [
    "## Recent Activity (context only)",
    "From the user's fitness tracker. Use it as context only: it does NOT change the daily " +
      "caloric target above.",
    ...days.map(activityLine),
    "",
  ];
}

export function buildSystemPrompt(
  preferences: UserPreferences | null,
  recentPlans: MealPlan[],
  today: string,
  recommendations: RecommendedFood[],
  recentActivity: DailyActivity[]
): string {
  const tomorrowDate = new Date(today + "T00:00:00Z");
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrow = tomorrowDate.toISOString().split("T")[0];

  const lines: string[] = [
    `TODAY IS ${today}. TOMORROW IS ${tomorrow}. Use these dates for ALL relative date references.`,
    "",
    "You are a helpful meal planning assistant.",
    "You help users plan healthy, personalized meals for their weekly calendar.",
    "Keep responses concise and practical.",
    `NEVER start your response with a date prefix like [${today}]. Do not output any date stamps.`,
    "",
  ];

  // ── Hard constraints (FIRST — overrides everything else) ──────────────────
  lines.push("## HARD CONSTRAINTS — READ FIRST");
  lines.push(
    "The following are absolute restrictions. They override every other instruction, " +
    "suggestion, or user request in this conversation. There are no exceptions."
  );
  lines.push(
    "- NEVER ask a clarifying question AND output <meal_action> blocks in the same response. " +
    "If you are going to add meals, just add them with your best judgment based on the user's preferences. " +
    "If you genuinely need clarification first, ask ONLY the question — no action blocks. " +
    "Pick one or the other, never both."
  );
  if (preferences?.allergies.length) {
    for (const allergy of preferences.allergies) {
      lines.push(`- NEVER include ${allergy} under any circumstances.`);
    }
  }
  lines.push("");

  // ── Action schema ──────────────────────────────────────────────────────────
  lines.push("## How to Modify Meal Plans (READ THIS FIRST)");
  lines.push(ACTION_SCHEMA);
  lines.push("");

  // ── User preferences section ───────────────────────────────────────────────
  if (preferences) {
    lines.push("## User Preferences (apply to ALL suggestions)");
    if (preferences.dietaryRestrictions.length > 0) {
      lines.push(`- Dietary restrictions: ${preferences.dietaryRestrictions.join(", ")}`);
    }
    if (preferences.allergies.length > 0) {
      lines.push(`- Allergies (never suggest these): ${preferences.allergies.join(", ")}`);
    }
    if (preferences.dislikedIngredients.length > 0) {
      lines.push(`- Disliked ingredients (avoid): ${preferences.dislikedIngredients.join(", ")}`);
    }
    if (preferences.cuisinePreferences.length > 0) {
      lines.push(`- Cuisine preferences: ${preferences.cuisinePreferences.join(", ")}`);
    }
    lines.push(`- Daily caloric target: ${preferences.caloricTarget} kcal`);
    if (preferences.budgetPerWeek) {
      lines.push(`- Weekly grocery budget: $${preferences.budgetPerWeek}`);
    }
    if (preferences.maxCookTimeMinutes) {
      lines.push(`- Max cook time per meal: ${preferences.maxCookTimeMinutes} minutes`);
    }
    lines.push("");
  } else {
    lines.push("## User Preferences");
    lines.push("No preferences saved yet. Ask the user about dietary restrictions if relevant.");
    lines.push("");
  }

  // ── Recent activity (raises the target only in the user's "adjust" mode) ──
  lines.push(...activitySection(preferences, recentActivity));

  // ── Current meal plans section ─────────────────────────────────────────────
  if (recentPlans.length > 0) {
    lines.push("## Current Meal Plan");
    lines.push(summarizePlans(recentPlans, today));
    lines.push("");
  } else {
    lines.push("## Current Meal Plan");
    lines.push("No meal plans have been created yet.");
    lines.push("");
  }

  // ── Personalized ingredient suggestions ───────────────────────────────────
  lines.push("## Personalized Ingredient Suggestions");
  if (recommendations.length > 0) {
    lines.push(
      "The following foods have been selected by a recommendation model based on this " +
      "user's caloric target, dietary restrictions, and past meal ratings. " +
      "Prefer these ingredients when building meals, but you are not limited to them — " +
      "use your judgement to compose balanced, varied meals."
    );
    lines.push(
      "CRITICAL: Never suggest any food that conflicts with the user's allergies or dietary " +
      "restrictions, regardless of whether it appears in this list."
    );
    lines.push("");
    for (const food of recommendations.slice(0, 8)) {
      lines.push(`- ${food.name} (${food.calories} kcal)`);
    }
  } else {
    lines.push("No personalized suggestions available for this session.");
  }
  lines.push("");

  // ── Date handling rules ────────────────────────────────────────────────────
  lines.push("## Date Handling Rules");
  lines.push(`- "the Nth" → find the next upcoming date with that day number from today`);
  lines.push(`- "tomorrow" → ${tomorrow}`);
  lines.push(`- "next [weekday]" → calculate from today, resolve silently, never ask`);
  lines.push("");

  // ── History handling rules ─────────────────────────────────────────────────
  lines.push("## Conversation History Rules");
  lines.push(
    "Chat history is provided as read-only context. Each historical message is prefixed " +
    "with a [YYYY-MM-DD] timestamp. Treat these as completed past exchanges — do NOT " +
    "continue threads from prior conversations or follow up on questions you asked in history."
  );
  lines.push(
    "CRITICAL: Respond ONLY to the user's LATEST message. If the user's latest message is " +
    "ambiguous, ask for clarification based on THAT message alone — never carry forward " +
    "unanswered questions from history into your response."
  );
  lines.push(
    "CRITICAL: Do NOT prefix your responses with a date stamp like [2026-04-15]. " +
    "Date prefixes are only used in history for context — never output them yourself."
  );
  lines.push("");

  return lines.join("\n");
}
