import {
  ActivityCalorieMode,
  DailyActivityFields,
  DayMeals,
  ExerciseKind,
  ExerciseSearch,
  GeneratedRecipe,
  Meal,
  MealStatus,
  MealType,
  MuscleGroup,
  NewExerciseFields,
  NutritionalInfo,
  RecipeIngredient,
  RecipeStep,
  SessionExercise,
  TemplateExercise,
  WorkoutTemplate,
} from "@/lib/interfaces";

// ─── Meal-plan validators ──────────────────────────────────────────────────────

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const VALID_MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const VALID_STATUSES: MealStatus[] = ["planned", "in-progress", "none"];
const REQUIRED_MACROS = ["calories", "protein", "carbs", "fat"] as const;
const OPTIONAL_MACROS = ["fiber", "sodium"] as const;
const MEAL_FIELDS: (keyof Meal)[] = [
  "id", "name", "type", "time", "image", "description", "nutrition", "ingredients", "ingredientAmounts", "cuisine",
  "rating", "recipeId", "servings", "skipped", "skippedAt",
];

/** A real calendar date in YYYY-MM-DD form (2026-02-30 and 2026-13-45 are rejected). */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE_REGEX.test(value)) return false;
  const time = Date.parse(value);
  // Date.parse rolls impossible days over (02-30 → 03-02), so compare the round trip.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

/** A date or date-time in ISO form, e.g. "2026-12-18" or `new Date().toISOString()`. */
function isIsoDateTime(value: unknown): value is string {
  return typeof value === "string" && isValidIsoDate(value.slice(0, 10)) && !Number.isNaN(Date.parse(value));
}

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function validateNutrition(n: unknown): n is NutritionalInfo {
  if (typeof n !== "object" || n === null) return false;
  const obj = n as Record<string, unknown>;
  return (
    REQUIRED_MACROS.every((macro) => isAmount(obj[macro])) &&
    OPTIONAL_MACROS.every((macro) => obj[macro] === undefined || isAmount(obj[macro]))
  );
}

export function validateMeal(m: unknown): m is Meal {
  if (typeof m !== "object" || m === null) return false;
  const obj = m as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    typeof obj.name === "string" &&
    VALID_MEAL_TYPES.includes(obj.type as MealType) &&
    typeof obj.time === "string" &&
    typeof obj.image === "string" &&
    validateNutrition(obj.nutrition) &&
    (obj.recipeId === undefined || typeof obj.recipeId === "string") &&
    (obj.servings === undefined || isServingCount(obj.servings)) &&
    (obj.ingredientAmounts === undefined || isUsIngredientList(obj.ingredientAmounts)) &&
    (obj.cuisine === undefined || isMealCuisine(obj.cuisine)) &&
    (obj.skipped === undefined || typeof obj.skipped === "boolean") &&
    (obj.skippedAt === undefined || isIsoDateTime(obj.skippedAt))
  );
}

/** A meal's cuisine label, e.g. "Italian": 1–MAX_LABEL_LENGTH characters. */
export function isMealCuisine(value: unknown): value is string {
  return isFilledText(value, MAX_LABEL_LENGTH);
}

/** A meal's structured ingredients: at most MAX_LIST_ITEMS, each with a US unit. */
export function isUsIngredientList(value: unknown): value is RecipeIngredient[] {
  return Array.isArray(value) && value.length <= MAX_LIST_ITEMS && value.every(isUsIngredient);
}

export function validateDayMeals(d: unknown): d is DayMeals {
  if (typeof d !== "object" || d === null) return false;
  const obj = d as Record<string, unknown>;
  return (
    isValidIsoDate(obj.date) &&
    VALID_STATUSES.includes(obj.status as MealStatus) &&
    Array.isArray(obj.meals) &&
    obj.meals.every(validateMeal)
  );
}

const OBJECT_ID_REGEX = /^[0-9a-f]{24}$/i;

/** A MongoDB ObjectId in hex, e.g. a document id taken from a URL. */
export function isObjectId(value: unknown): value is string {
  return typeof value === "string" && OBJECT_ID_REGEX.test(value);
}
const DAYS_PER_WEEK = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Body of POST /api/meal-plan/recipe. Returns the first error message, or null when valid. */
export function validateRecipePlacement(body: Record<string, unknown>): string | null {
  const { recipeId } = body;
  if (!isObjectId(recipeId)) return "recipeId must be a recipe id.";
  return validateMealSlot(body);
}

/** Body of POST /api/recipes/generate. Returns the first error message, or null when valid. */
export function validateRecipeGeneration(body: Record<string, unknown>): string | null {
  if (body.newVersion !== undefined && typeof body.newVersion !== "boolean") return "newVersion must be true or false.";
  return validateMealSlot(body);
}

/** `{ weekStartDate, date, mealType }` naming one meal slot in a week's plan. */
function validateMealSlot(body: Record<string, unknown>): string | null {
  const { weekStartDate, date, mealType } = body;
  if (!isValidIsoDate(weekStartDate)) return "weekStartDate must be a valid ISO date string (YYYY-MM-DD).";
  if (!isValidIsoDate(date)) return "date must be a valid ISO date string (YYYY-MM-DD).";
  const dayOfWeek = (Date.parse(date) - Date.parse(weekStartDate)) / MS_PER_DAY;
  if (dayOfWeek < 0 || dayOfWeek >= DAYS_PER_WEEK) return "date must fall in the week starting weekStartDate.";
  if (!VALID_MEAL_TYPES.includes(mealType as MealType)) return `mealType must be one of ${VALID_MEAL_TYPES.join(", ")}.`;
  return null;
}

function pickPresent<T extends object>(obj: T, keys: readonly (keyof T)[]): Partial<T> {
  return Object.fromEntries(keys.filter((key) => key in obj).map((key) => [key, obj[key]])) as Partial<T>;
}

/**
 * Copies a validated day, keeping only the fields in DayMeals, Meal and NutritionalInfo.
 * Unknown fields are dropped rather than rejected so that weeks already saved with
 * extra fields can still be loaded, edited and saved again.
 */
export function withKnownFields(day: DayMeals): DayMeals {
  return {
    date: day.date,
    status: day.status,
    meals: day.meals.map((meal) => ({
      ...(pickPresent(meal, MEAL_FIELDS) as Meal),
      nutrition: pickPresent(meal.nutrition, [...REQUIRED_MACROS, ...OPTIONAL_MACROS]) as NutritionalInfo,
    })),
  };
}

// ─── Cookbook + shopping-list validators ───────────────────────────────────────
// Each returns the first error message, or null when the body is valid.

export const MAX_NAME_LENGTH = 200; // titles, list names, ingredient and item names
export const MAX_TEXT_LENGTH = 5_000; // notes
export const MAX_STEP_LENGTH = 500;
export const MIN_TIMER_SECONDS = 5;
export const MAX_TIMER_SECONDS = 6 * 60 * 60; // 6 hours
export const MAX_TIMER_LABEL_LENGTH = 40;
export const MAX_LABEL_LENGTH = 50; // units, tags
export const MAX_URL_LENGTH = 2_000;
export const MAX_LIST_ITEMS = 200; // ingredients, steps, tags, shopping-list items

type FieldRule = (value: unknown) => string | null;

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

function isIngredient(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const { name, amount, unit } = value as Record<string, unknown>;
  return (
    isText(name, MAX_NAME_LENGTH) &&
    isAmount(amount) &&
    isText(unit, MAX_LABEL_LENGTH)
  );
}

function isTimerSeconds(value: unknown): boolean {
  return isWholeNumberIn(value, MIN_TIMER_SECONDS, MAX_TIMER_SECONDS);
}

function isWholeNumberIn(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isRecipeStep(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const { text, timerSeconds, timerLabel, ...unknownFields } = value as Record<string, unknown>;
  return (
    Object.keys(unknownFields).length === 0 &&
    isText(text, MAX_STEP_LENGTH) &&
    (timerSeconds === undefined || isTimerSeconds(timerSeconds)) &&
    (timerLabel === undefined || isText(timerLabel, MAX_TIMER_LABEL_LENGTH))
  );
}

function isShoppingListItem(value: unknown): boolean {
  if (!isIngredient(value)) return false;
  const { checked, recipeId } = value as Record<string, unknown>;
  return typeof checked === "boolean" && (recipeId === undefined || typeof recipeId === "string");
}

function nameRule(field: string): FieldRule {
  return (value) => {
    if (typeof value !== "string" || value.trim() === "") return `${field} is required`;
    return value.length > MAX_NAME_LENGTH ? `${field} must be at most ${MAX_NAME_LENGTH} characters` : null;
  };
}

function listRule(field: string, isItem: (value: unknown) => boolean, itemShape: string): FieldRule {
  return (value) => {
    if (!Array.isArray(value)) return `${field} must be an array`;
    if (value.length > MAX_LIST_ITEMS) return `${field} must have at most ${MAX_LIST_ITEMS} items`;
    return value.every(isItem) ? null : `each of ${field} must be ${itemShape}`;
  };
}

function textRule(field: string, maxLength: number): FieldRule {
  return (value) => (isText(value, maxLength) ? null : `${field} must be text of at most ${maxLength} characters`);
}

const RECIPE_RULES: Record<string, FieldRule> = {
  title: nameRule("title"),
  ingredients: listRule("ingredients", isIngredient, "{ name, amount ≥ 0, unit }"),
  steps: listRule(
    "steps",
    isRecipeStep,
    `{ text ≤ ${MAX_STEP_LENGTH} chars, timerSeconds? whole ${MIN_TIMER_SECONDS}–${MAX_TIMER_SECONDS}, timerLabel? ≤ ${MAX_TIMER_LABEL_LENGTH} chars }`
  ),
  servings: (value) => (typeof value === "number" && value >= 1 ? null : "servings must be a positive number"),
  macros: (value) =>
    validateNutrition(value) ? null : "macros must include calories, protein, carbs, and fat, each a number ≥ 0",
  tags: listRule("tags", (tag) => isText(tag, MAX_LABEL_LENGTH), `text of at most ${MAX_LABEL_LENGTH} characters`),
  notes: textRule("notes", MAX_TEXT_LENGTH),
  photoUrl: textRule("photoUrl", MAX_URL_LENGTH),
  isFavorite: (value) => (typeof value === "boolean" ? null : "isFavorite must be true or false"),
  lastCooked: (value) => (isIsoDateTime(value) ? null : "lastCooked must be an ISO date"),
  savedToCookbook: (value) => (typeof value === "boolean" ? null : "savedToCookbook must be true or false"),
};
const REQUIRED_RECIPE_FIELDS = ["title", "ingredients", "steps", "servings", "macros"];

const SHOPPING_LIST_RULES: Record<string, FieldRule> = {
  name: nameRule("name"),
  items: listRule("items", isShoppingListItem, "{ name, amount ≥ 0, unit, checked }"),
};

/** Checks required fields always, and optional fields only when present. */
function firstError(
  body: Record<string, unknown>,
  rules: Record<string, FieldRule>,
  requiredFields: string[] = []
): string | null {
  for (const [field, rule] of Object.entries(rules)) {
    if (!(field in body) && !requiredFields.includes(field)) continue;
    const error = rule(body[field]);
    if (error) return error;
  }
  return null;
}

export function validateNewRecipe(body: Record<string, unknown>): string | null {
  return firstError(body, RECIPE_RULES, REQUIRED_RECIPE_FIELDS);
}

export function validateRecipeUpdate(updates: Record<string, unknown>): string | null {
  return firstError(updates, RECIPE_RULES);
}

export function validateShoppingList(body: Record<string, unknown>): string | null {
  return firstError(body, SHOPPING_LIST_RULES, ["name"]);
}

export function validateShoppingListUpdate(updates: Record<string, unknown>): string | null {
  return firstError(updates, SHOPPING_LIST_RULES);
}

// ─── Workout-template validator ────────────────────────────────────────────────

const MAX_TEMPLATE_EXERCISES = 30;
const MAX_TARGET_SETS = 20;
const MAX_REST_SECONDS = 10 * 60;

function isTemplateExercise(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { exerciseSlug, targetSets, targetReps, restSeconds, notes, ...unknownFields } = value;
  return (
    Object.keys(unknownFields).length === 0 &&
    isFilledText(exerciseSlug, MAX_NAME_LENGTH) &&
    isWholeNumberIn(targetSets, 1, MAX_TARGET_SETS) &&
    (targetReps === undefined || isText(targetReps, MAX_LABEL_LENGTH)) &&
    (restSeconds === undefined || isWholeNumberIn(restSeconds, 0, MAX_REST_SECONDS)) &&
    (notes === undefined || isText(notes, MAX_TEXT_LENGTH))
  );
}

const WORKOUT_TEMPLATE_RULES: Record<string, FieldRule> = {
  name: nameRule("name"),
  exercises: (value) => {
    if (!Array.isArray(value) || value.length > MAX_TEMPLATE_EXERCISES) {
      return `exercises must be an array of at most ${MAX_TEMPLATE_EXERCISES} items`;
    }
    return value.every(isTemplateExercise)
      ? null
      : `each of exercises must be { exerciseSlug, targetSets whole 1–${MAX_TARGET_SETS}, ` +
          `targetReps? ≤ ${MAX_LABEL_LENGTH} chars, restSeconds? whole 0–${MAX_REST_SECONDS}, notes? ≤ ${MAX_TEXT_LENGTH} chars }`;
  },
};

/** Body of POST /api/workouts/templates and PUT /api/workouts/templates/[id] (both need every field). */
export function validateWorkoutTemplate(body: Record<string, unknown>): string | null {
  return firstError(body, WORKOUT_TEMPLATE_RULES, ["name", "exercises"]);
}

/** The fields a validated template body stores; anything else in the body is ignored. */
export function toTemplateFields(body: Record<string, unknown>): Pick<WorkoutTemplate, "name" | "exercises"> {
  return { name: (body.name as string).trim(), exercises: body.exercises as TemplateExercise[] };
}

// ─── Workout-session validators ─────────────────────────────────────────────────

export const MAX_SESSION_EXERCISES = 30;
const MAX_SETS_PER_EXERCISE = 30;
const MAX_REPS = 100;
const MAX_SET_SECONDS = 60 * 60;
const MIN_RPE = 6;
const MAX_RPE = 10;
const WEIGHT_UNITS = ["kg", "lb"];

/** 6–10 in steps of 0.5. */
function isRpe(value: unknown): boolean {
  return typeof value === "number" && value >= MIN_RPE && value <= MAX_RPE && Number.isInteger(value * 2);
}

function isWorkoutSet(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { weightKg, enteredUnit, enteredWeight, reps, durationSeconds, rpe, isWarmup, completed, completedAt, notes, ...unknownFields } = value;
  return (
    Object.keys(unknownFields).length === 0 &&
    typeof completed === "boolean" &&
    (weightKg === undefined || isAmount(weightKg)) &&
    (enteredUnit === undefined || WEIGHT_UNITS.includes(enteredUnit as string)) &&
    (enteredWeight === undefined || isAmount(enteredWeight)) &&
    (reps === undefined || isWholeNumberIn(reps, 0, MAX_REPS)) &&
    (durationSeconds === undefined || isWholeNumberIn(durationSeconds, 0, MAX_SET_SECONDS)) &&
    (rpe === undefined || isRpe(rpe)) &&
    (isWarmup === undefined || typeof isWarmup === "boolean") &&
    (completedAt === undefined || isIsoDateTime(completedAt)) &&
    (notes === undefined || isText(notes, MAX_TEXT_LENGTH))
  );
}

function isSessionExercise(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { exerciseSlug, exerciseName, sets, restSeconds, notes, ...unknownFields } = value;
  return (
    Object.keys(unknownFields).length === 0 &&
    isFilledText(exerciseSlug, MAX_NAME_LENGTH) &&
    isFilledText(exerciseName, MAX_NAME_LENGTH) &&
    (restSeconds === undefined || isWholeNumberIn(restSeconds, 0, MAX_REST_SECONDS)) &&
    Array.isArray(sets) &&
    sets.length <= MAX_SETS_PER_EXERCISE &&
    sets.every(isWorkoutSet) &&
    (notes === undefined || isText(notes, MAX_TEXT_LENGTH))
  );
}

const SESSION_START_RULES: Record<string, FieldRule> = {
  date: (value) => (isValidIsoDate(value) ? null : "date must be a valid ISO date (YYYY-MM-DD)"),
  templateId: (value) => (isObjectId(value) ? null : "templateId must be a template id"),
};

const SESSION_EXERCISES_RULES: Record<string, FieldRule> = {
  exercises: sizedListRule(
    "exercises",
    0,
    MAX_SESSION_EXERCISES,
    isSessionExercise,
    `{ exerciseSlug, exerciseName, sets: at most ${MAX_SETS_PER_EXERCISE} of { completed, weightKg? ≥ 0, ` +
      `enteredUnit? kg|lb, enteredWeight? ≥ 0, reps? whole 0–${MAX_REPS}, durationSeconds? whole 0–${MAX_SET_SECONDS}, ` +
      `rpe? ${MIN_RPE}–${MAX_RPE} in 0.5 steps, isWarmup?, completedAt? ISO time, notes? }, ` +
      `restSeconds? whole 0–${MAX_REST_SECONDS}, notes? }`
  ),
};

/** Body of POST /api/workouts/sessions: `{ date, templateId? }`. */
export function validateSessionStart(body: Record<string, unknown>): string | null {
  return firstError(body, SESSION_START_RULES, ["date"]);
}

/** Body of PUT /api/workouts/sessions/[id]: `{ exercises }`, every exercise and set in full. */
export function validateSessionExercises(body: Record<string, unknown>): string | null {
  return firstError(body, SESSION_EXERCISES_RULES, ["exercises"]);
}

/** Validated session exercises as stored: completedAt becomes a Date. */
export function toSessionExercises(exercises: unknown[]): SessionExercise[] {
  return (exercises as SessionExercise[]).map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) =>
      set.completedAt === undefined ? set : { ...set, completedAt: new Date(set.completedAt) }
    ),
  }));
}

// ─── Exercise library ──────────────────────────────────────────────────────────

export const MUSCLE_GROUP_NAMES: MuscleGroup[] = [
  "chest", "back", "shoulders", "biceps", "triceps", "forearms",
  "quads", "hamstrings", "glutes", "calves", "abs", "other",
];
const EXERCISE_KINDS: ExerciseKind[] = ["weight_reps", "bodyweight_reps", "duration"];

function isMuscleGroup(value: unknown): value is MuscleGroup {
  return MUSCLE_GROUP_NAMES.includes(value as MuscleGroup);
}

const NEW_EXERCISE_RULES: Record<string, FieldRule> = {
  name: nameRule("name"),
  kind: (value) =>
    EXERCISE_KINDS.includes(value as ExerciseKind) ? null : `kind must be one of ${EXERCISE_KINDS.join(", ")}`,
  primaryMuscles: sizedListRule("primaryMuscles", 1, MUSCLE_GROUP_NAMES.length, isMuscleGroup, "a muscle group"),
  secondaryMuscles: sizedListRule("secondaryMuscles", 0, MUSCLE_GROUP_NAMES.length, isMuscleGroup, "a muscle group"),
  equipment: textRule("equipment", MAX_LABEL_LENGTH),
};

/** Body of POST /api/workouts/exercises: `{ name, kind, primaryMuscles, secondaryMuscles?, equipment? }`. */
export function validateNewExercise(body: Record<string, unknown>): string | null {
  return firstError(body, NEW_EXERCISE_RULES, ["name", "kind", "primaryMuscles"]);
}

/** The fields a validated exercise body stores; anything else in the body is ignored. */
export function toNewExerciseFields(body: Record<string, unknown>): NewExerciseFields {
  const { name, kind, primaryMuscles, secondaryMuscles = [], equipment } = body as unknown as NewExerciseFields;
  return {
    name: name.trim(),
    kind,
    primaryMuscles: [...new Set(primaryMuscles)],
    secondaryMuscles: [...new Set(secondaryMuscles)],
    ...(equipment !== undefined && { equipment }),
  };
}

/** The query of GET /api/workouts/exercises (`q`, `muscle`, `equipment`, each optional), or an error. */
export function parseExerciseSearch(params: URLSearchParams): ExerciseSearch | string {
  // An empty value (e.g. "any muscle" selected) means no filter.
  const q = params.get("q") || undefined;
  const muscle = params.get("muscle") || undefined;
  const equipment = params.get("equipment") || undefined;
  if (q !== undefined && q.length > MAX_NAME_LENGTH) return `q must be at most ${MAX_NAME_LENGTH} characters`;
  if (muscle !== undefined && !isMuscleGroup(muscle)) return `muscle must be one of ${MUSCLE_GROUP_NAMES.join(", ")}`;
  if (equipment !== undefined && equipment.length > MAX_LABEL_LENGTH) {
    return `equipment must be at most ${MAX_LABEL_LENGTH} characters`;
  }
  return { q, muscle, equipment };
}

// ─── Generated-recipe validator ────────────────────────────────────────────────
// Bounds from docs/design/recipes-and-cook-mode.md §4. The LLM's JSON schema can't enforce
// lengths or ranges, so they are checked here and the errors are sent back on the retry.

export const MAX_GENERATED_TITLE_LENGTH = 120;
export const MAX_SERVINGS = 12;
export const DEFAULT_SERVINGS = 1; // when the user has no defaultServings preference
export const MAX_GENERATED_INGREDIENTS = 40;
export const MAX_GENERATED_STEPS = 30;
export const MAX_TOTAL_TIME_MINUTES = 600;
export const MAX_GENERATED_TAGS = 8;
export const MAX_GENERATED_TAG_LENGTH = 30;
// US units only for now (James, 2026-12-12); "" means a count with no unit, e.g. "2 eggs".
export const US_UNITS = ["tsp", "tbsp", "cup", "fl oz", "oz", "lb", "piece", "clove", "can", "pinch", ""];

const INGREDIENT_FIELDS = ["name", "amount", "unit"] as const;
const STEP_FIELDS = ["text", "timerSeconds", "timerLabel"] as const;

export type GeneratedRecipeResult = { ok: true; recipe: GeneratedRecipe } | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFilledText(value: unknown, maxLength: number): value is string {
  return isText(value, maxLength) && value.trim() !== "";
}

export const MAX_WEEKLY_WORKOUT_GOAL = 7;
export const DEFAULT_WEEKLY_WORKOUT_GOAL = 3; // when the user has no weeklyWorkoutGoal (James, 2026-12-12: decision 7)

/** The weeklyWorkoutGoal preference: a whole number of workouts a week, 1 to MAX_WEEKLY_WORKOUT_GOAL. */
export function isWeeklyWorkoutGoal(value: unknown): value is number {
  return isWholeNumberIn(value, 1, MAX_WEEKLY_WORKOUT_GOAL);
}

const ACTIVITY_CALORIE_MODES: readonly ActivityCalorieMode[] = ["off", "show", "adjust"];
export const MAX_ACTIVITY_CALORIE_SHARE = 100; // percent
export const MAX_ACTIVITY_CALORIE_CAP = 2000; // kcal

export function isActivityCalorieMode(value: unknown): value is ActivityCalorieMode {
  return ACTIVITY_CALORIE_MODES.includes(value as ActivityCalorieMode);
}

/** The activityCalorieShare preference: a whole percentage, 1 to MAX_ACTIVITY_CALORIE_SHARE. */
export function isActivityCalorieShare(value: unknown): value is number {
  return isWholeNumberIn(value, 1, MAX_ACTIVITY_CALORIE_SHARE);
}

/** The activityCalorieCap preference: a whole number of kcal, 1 to MAX_ACTIVITY_CALORIE_CAP. */
export function isActivityCalorieCap(value: unknown): value is number {
  return isWholeNumberIn(value, 1, MAX_ACTIVITY_CALORIE_CAP);
}

/** A whole number of servings from 1 to MAX_SERVINGS (recipes and the defaultServings preference). */
export function isServingCount(value: unknown): value is number {
  return isWholeNumberIn(value, 1, MAX_SERVINGS);
}

/** An ingredient as the LLM writes it (generated recipes, meal chat): a name, an amount > 0 and a US unit. */
export function isUsIngredient(value: unknown): value is RecipeIngredient {
  if (!isRecord(value)) return false;
  const { name, amount, unit } = value;
  return (
    isFilledText(name, MAX_NAME_LENGTH) &&
    isAmount(amount) &&
    amount > 0 &&
    US_UNITS.includes(unit as string)
  );
}

function isGeneratedStep(value: unknown): boolean {
  // Unknown fields are dropped later, so only the known ones are checked.
  return isRecord(value) && isFilledText(value.text, MAX_STEP_LENGTH) && isRecipeStep(pickPresent(value, STEP_FIELDS));
}

function sizedListRule(
  field: string,
  min: number,
  max: number,
  isItem: (value: unknown) => boolean,
  itemShape: string
): FieldRule {
  return (value) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) {
      return `${field} must be an array of ${min}–${max} items`;
    }
    return value.every(isItem) ? null : `each of ${field} must be ${itemShape}`;
  };
}

const GENERATED_RECIPE_RULES: Record<keyof GeneratedRecipe, FieldRule> = {
  title: (value) =>
    isFilledText(value, MAX_GENERATED_TITLE_LENGTH)
      ? null
      : `title must be text of 1–${MAX_GENERATED_TITLE_LENGTH} characters`,
  servings: (value) =>
    isServingCount(value) ? null : `servings must be a whole number from 1 to ${MAX_SERVINGS}`,
  ingredients: sizedListRule(
    "ingredients",
    1,
    MAX_GENERATED_INGREDIENTS,
    isUsIngredient,
    `{ name, amount > 0, unit } with unit one of ${US_UNITS.map((unit) => `"${unit}"`).join(", ")}`
  ),
  steps: sizedListRule(
    "steps",
    1,
    MAX_GENERATED_STEPS,
    isGeneratedStep,
    `{ text of 1–${MAX_STEP_LENGTH} chars, timerSeconds? whole ${MIN_TIMER_SECONDS}–${MAX_TIMER_SECONDS}, timerLabel? ≤ ${MAX_TIMER_LABEL_LENGTH} chars }`
  ),
  macros: (value) =>
    validateNutrition(value) ? null : "macros must include calories, protein, carbs, and fat, each a number ≥ 0",
  totalTimeMinutes: (value) =>
    isWholeNumberIn(value, 1, MAX_TOTAL_TIME_MINUTES)
      ? null
      : `totalTimeMinutes must be a whole number from 1 to ${MAX_TOTAL_TIME_MINUTES}`,
  tags: sizedListRule(
    "tags",
    0,
    MAX_GENERATED_TAGS,
    (tag) => isText(tag, MAX_GENERATED_TAG_LENGTH),
    `text of at most ${MAX_GENERATED_TAG_LENGTH} characters`
  ),
};

/**
 * Case-insensitive substring match of ingredient names against what the user avoids.
 * A safety net only: "butter" does not match the allergy "dairy".
 */
function avoidedIngredientErrors(ingredients: RecipeIngredient[], avoidIngredients: string[]): string[] {
  const terms = avoidIngredients.map((term) => term.trim()).filter((term) => term !== "");
  return ingredients.flatMap(({ name }) =>
    terms
      .filter((term) => singularForms(term.toLowerCase()).some((form) => name.toLowerCase().includes(form)))
      .map((term) => `ingredient "${name}" contains "${term}", which the user must avoid`)
  );
}

/**
 * Users list allergies in the plural ("peanuts", "tomatoes", "strawberries"); ingredients are often
 * singular. Both candidates are kept because "cookies" → "cookie" but "cherries" → "cherry".
 */
function singularForms(term: string): string[] {
  return [term.replace(/ies$/, "y"), term.replace(/(?<=o)es$|s$/, "")].filter((form) => form !== "");
}

/** Checks the LLM's recipe and returns a copy with only known fields, or every error found. */
export function validateGeneratedRecipe(value: unknown, avoidIngredients: string[]): GeneratedRecipeResult {
  if (!isRecord(value)) return { ok: false, errors: ["recipe must be a JSON object"] };

  const errors = Object.entries(GENERATED_RECIPE_RULES)
    .map(([field, rule]) => rule(value[field]))
    .filter((error): error is string => error !== null);
  // The retry gets one chance, so avoided ingredients are reported alongside any other errors.
  if (GENERATED_RECIPE_RULES.ingredients(value.ingredients) === null) {
    errors.push(...avoidedIngredientErrors(value.ingredients as RecipeIngredient[], avoidIngredients));
  }
  if (errors.length > 0) return { ok: false, errors };

  const recipe = value as unknown as GeneratedRecipe;

  return {
    ok: true,
    recipe: {
      title: recipe.title,
      servings: recipe.servings,
      ingredients: recipe.ingredients.map((ingredient) => pickPresent(ingredient, INGREDIENT_FIELDS) as RecipeIngredient),
      steps: recipe.steps.map((step) => pickPresent(step, STEP_FIELDS) as RecipeStep),
      macros: pickPresent(recipe.macros, [...REQUIRED_MACROS, ...OPTIONAL_MACROS]) as NutritionalInfo,
      totalTimeMinutes: recipe.totalTimeMinutes,
      tags: [...recipe.tags],
    },
  };
}

/** Body of POST /api/activity/tokens: `{ name }`. */
export function validateIngestTokenName(body: Record<string, unknown>): string | null {
  return nameRule("name")(body.name);
}

// ─── Activity ingest ───────────────────────────────────────────────────────────

const MAX_INGEST_DAYS = 14;
const MAX_STEPS = 200_000;
const MAX_ACTIVE_CALORIES = 20_000;
const MAX_WORKOUTS_PER_DAY = 20;
const MAX_WORKOUT_MINUTES = 24 * 60;
const MAX_WORKOUT_CALORIES = 10_000;

/** One day as the Shortcut sends it, with workout start times as Dates. */
type IngestedDay = { date: string } & DailyActivityFields;

function isAmountUpTo(value: unknown, max: number): value is number {
  return isAmount(value) && value <= max;
}

function isActivityWorkout(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { type, start, durationMinutes, calories, ...unknownFields } = value;
  return (
    Object.keys(unknownFields).length === 0 &&
    isFilledText(type, MAX_LABEL_LENGTH) &&
    isIsoDateTime(start) &&
    isAmountUpTo(durationMinutes, MAX_WORKOUT_MINUTES) &&
    (calories === undefined || isAmountUpTo(calories, MAX_WORKOUT_CALORIES))
  );
}

function isActivityDay(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { date, steps, activeCalories, workouts, ...unknownFields } = value;
  return (
    Object.keys(unknownFields).length === 0 &&
    isValidIsoDate(date) &&
    isAmountUpTo(steps, MAX_STEPS) &&
    isAmountUpTo(activeCalories, MAX_ACTIVE_CALORIES) &&
    Array.isArray(workouts) &&
    workouts.length <= MAX_WORKOUTS_PER_DAY &&
    workouts.every(isActivityWorkout)
  );
}

const ACTIVITY_INGEST_RULES: Record<string, FieldRule> = {
  days: sizedListRule(
    "days",
    1,
    MAX_INGEST_DAYS,
    isActivityDay,
    `{ date YYYY-MM-DD, steps 0–${MAX_STEPS}, activeCalories 0–${MAX_ACTIVE_CALORIES}, workouts: at most ` +
      `${MAX_WORKOUTS_PER_DAY} of { type, start ISO time, durationMinutes 0–${MAX_WORKOUT_MINUTES}, ` +
      `calories? 0–${MAX_WORKOUT_CALORIES} } }`
  ),
};

/** Body of POST /api/activity/ingest: `{ days }`, 1–14 distinct days. */
export function validateActivityIngest(body: Record<string, unknown>): string | null {
  const error = firstError(body, ACTIVITY_INGEST_RULES, ["days"]);
  if (error) return error;
  const dates = (body.days as { date: string }[]).map((day) => day.date);
  return new Set(dates).size === dates.length ? null : "each date may appear only once in days";
}

/** Validated days as stored: workout start times become Dates. */
export function toIngestedDays(days: unknown[]): IngestedDay[] {
  return (days as IngestedDay[]).map((day) => ({
    ...day,
    workouts: day.workouts.map((workout) => ({ ...workout, start: new Date(workout.start) })),
  }));
}
