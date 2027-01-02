import { ObjectId } from "mongodb";

// ─── User ──────────────────────────────────────────────────────────────────────

export interface User {
  _id?: ObjectId;
  fname: string;
  lname: string;
  email: string;
}

// ─── Meals ─────────────────────────────────────────────────────────────────────

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type MealStatus = "planned" | "in-progress" | "none";

export interface NutritionalInfo {
  calories: number;
  protein: number; // grams
  carbs: number;   // grams
  fat: number;     // grams
  fiber?: number;  // grams
  sodium?: number; // milligrams
}

export interface Meal {
  id: string;
  name: string;
  type: MealType;
  time: string;
  image: string;
  description?: string; // free-text summary, useful for LLM-generated meals
  nutrition: NutritionalInfo;
  ingredients?: string[]; // display text, e.g. "2 cup rice"
  ingredientAmounts?: RecipeIngredient[]; // the same ingredients structured (meal chat, B2); older meals have none
  cuisine?: string; // e.g. "Italian", from the meal chat (for Wrapped's top cuisine)
  rating?: number;
  recipeId?: string; // linked cookbook recipe: its current name and macros are shown
  servings?: number; // whole 1–12: this meal's recipe servings, over the defaultServings preference
  skipped?: boolean; // not eaten: Wrapped counts past planned meals as eaten unless skipped
  skippedAt?: string; // ISO time it was marked skipped
}

// DayMeals uses an ISO date string so it serializes cleanly to/from MongoDB
export interface DayMeals {
  date: string; // ISO 8601 date string, e.g. "2026-04-14"
  status: MealStatus;
  meals: Meal[];
}

// ─── User Preferences ──────────────────────────────────────────────────────────

/** Whether recent activity is left out of the meal chat, shown as context, or raises the day's calorie target. */
export type ActivityCalorieMode = "off" | "show" | "adjust";

export interface UserPreferences {
  _id?: ObjectId;
  userId: string;                  // matches session user email
  dietaryRestrictions: string[];   // e.g. ["vegetarian", "keto", "halal"]
  allergies: string[];             // e.g. ["peanuts", "shellfish", "dairy"]
  dislikedIngredients: string[];   // ingredients to avoid in suggestions
  cuisinePreferences: string[];    // e.g. ["Italian", "Mexican", "Asian"]
  caloricTarget: number;           // daily calorie goal
  budgetPerWeek?: number;          // optional weekly grocery budget (USD)
  maxCookTimeMinutes?: number;     // optional max cook time per meal
  defaultServings?: number;        // whole 1–12: servings for generated recipes; 1 when unset
  weeklyWorkoutGoal?: number;      // whole 1–7: workouts a week for the weekly summary; 3 when unset
  activityCalories?: ActivityCalorieMode; // "show" when unset
  activityCalorieShare?: number;   // whole 1–100: % of active calories added in "adjust" mode; 50 when unset
  activityCalorieCap?: number;     // whole 1–2000: most kcal "adjust" mode adds to a day; 500 when unset
  updatedAt: Date;
}

// ─── Meal Plan ─────────────────────────────────────────────────────────────────

export interface MealPlan {
  _id?: ObjectId;
  userId: string;        // matches session user email
  weekStartDate: string; // ISO date string for Monday of the planned week
  days: DayMeals[];      // 7 entries, one per day
  createdAt: Date;
  updatedAt: Date;
}

// ─── LLM Actions ───────────────────────────────────────────────────────────────
// Typed contract for what the LLM emits in ChatMessage.structuredOutput.
// The chat API reads this field and calls PATCH /api/meal-plan accordingly.

/** A meal as the chat writes it: ingredients are structured, or plain names in older replies. */
export type ChatMeal = Omit<Meal, "ingredients" | "ingredientAmounts"> & {
  ingredients?: string[] | RecipeIngredient[];
};

export interface LlmMealAction {
  action: "set_meal";
  date: string;    // ISO date "YYYY-MM-DD"
  meal: ChatMeal;  // full meal to insert/replace for that day; becomes a Meal via toPlannedMeal
}

export interface LlmClearAction {
  action: "clear_meal";
  date: string;       // ISO date "YYYY-MM-DD"
  mealType: MealType; // which meal slot to remove
}

export interface LlmPreferenceAction {
  action: "set_preference";
  defaultServings: number; // whole 1–12: the new defaultServings preference
}

export type LlmAction = LlmMealAction | LlmClearAction | LlmPreferenceAction;

// ─── Chat History ──────────────────────────────────────────────────────────────

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  _id?: ObjectId;
  userId: string;   // matches session user email
  role: ChatRole;
  content: string;
  timestamp: Date;
  // Structured JSON payload the LLM emits to update the meal plan, if present
  structuredOutput?: LlmAction;
}

export interface MealRating {
  _id?: ObjectId;
  userId: string;
  mealId: string;
  mealName: string;
  rating: number; // 1–5
  nutrition: NutritionalInfo;
  mealType?: MealType; // snapshot of the meal's type when rated; older ratings have none
  ratedAt: Date;
}

// ─── Cookbook ──────────────────────────────────────────────────────────────────

export interface RecipeIngredient {
  name: string;
  amount: number;
  unit: string;
}

export interface RecipeStep {
  text: string;
  timerSeconds?: number;
  timerLabel?: string;
}

export interface Recipe {
  _id?: ObjectId;
  userId: string;             // matches session user email
  title: string;
  photoUrl?: string;          // Vercel Blob URL
  ingredients: RecipeIngredient[];
  steps: (string | RecipeStep)[]; // older recipes hold plain strings; read through normalizeSteps()
  servings: number;           // base serving count
  macros: NutritionalInfo;    // per-serving macros
  tags: string[];
  notes?: string;
  isFavorite: boolean;
  lastCooked?: Date;
  source?: "manual" | "generated"; // missing means manual
  nameKey?: string;           // generated recipes: recipeNameKey() of the meal they were made for
  totalTimeMinutes?: number;  // generated recipes only
  savedToCookbook?: boolean;  // generated recipes show in "Mine" only once saved
  createdAt: Date;
  updatedAt: Date;
}

/** Which recipes the cookbook lists: generated ones stay out of "mine" until saved to it. */
export type RecipeView = "all" | "mine" | "generated";

/** What the LLM returns for "Get recipe"; the server adds userId, dates and source when saving. */
export interface GeneratedRecipe {
  title: string;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  macros: NutritionalInfo;    // per serving
  totalTimeMinutes: number;
  tags: string[];
}

// ─── Shopping List ─────────────────────────────────────────────────────────────

export interface ShoppingListItem {
  name: string;
  amount: number;
  unit: string;
  checked: boolean;
  recipeId?: string;          // optional reference to source recipe
}

export type BasketDecision = "approved" | "rejected";

/** A basket sent for approval by emailed link (B4). Nothing happens if it is never decided. */
export interface BasketApproval {
  status: "pending" | BasketDecision;
  tokenHash?: string;         // SHA-256 of the link's token; removed once it is used
  expiresAt: Date;
  decidedAt?: Date;
}

export interface ShoppingList {
  _id?: ObjectId;
  userId: string;             // matches session user email
  name: string;
  items: ShoppingListItem[];
  approval?: BasketApproval;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Workouts ──────────────────────────────────────────────────────────────────
// See docs/design/workout-tracker.md §3. All weights are stored in kg.

export type WeightUnit = "kg" | "lb";

export type MuscleGroup =
  | "chest" | "back" | "shoulders" | "biceps" | "triceps" | "forearms"
  | "quads" | "hamstrings" | "glutes" | "calves" | "abs" | "other";

export type ExerciseKind = "weight_reps" | "bodyweight_reps" | "duration";

export interface Exercise {
  _id?: ObjectId;
  slug: string;                 // stable id used everywhere: seed "Barbell_Bench_Press_-_Medium_Grip", own "user-<ObjectId>"
  name: string;
  kind: ExerciseKind;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipment?: string;           // "barbell", "dumbbell", "machine", ...
  instructions?: string[];
  source: "seed" | "user";
  userId?: string;              // set only when source is "user"; seed exercises have none
  archived?: boolean;           // user exercises are archived, never deleted, so history keeps working
}

/** The fields a user gives for their own exercise; the slug, source and userId are set on create. */
export type NewExerciseFields = Pick<Exercise, "name" | "kind" | "primaryMuscles" | "secondaryMuscles" | "equipment">;

/** Filters for the exercise library search; each one is optional. */
export interface ExerciseSearch {
  q?: string;
  muscle?: MuscleGroup;
  equipment?: string;
}

export interface TemplateExercise {
  exerciseSlug: string;
  targetSets: number;
  targetReps?: string;          // text, because ranges like "8-12" are normal
  restSeconds?: number;
  notes?: string;
}

export interface WorkoutTemplate {
  _id?: ObjectId;
  userId: string;
  name: string;
  exercises: TemplateExercise[]; // in order
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkoutSet {
  weightKg?: number;            // absent for bodyweight and duration exercises
  enteredUnit?: WeightUnit;     // what the user typed, so the display round-trips exactly
  enteredWeight?: number;
  reps?: number;
  durationSeconds?: number;
  rpe?: number;                 // 6–10 in 0.5 steps
  isWarmup?: boolean;           // warm-ups don't count toward PRs or volume
  completed: boolean;
  completedAt?: Date;
  notes?: string;
}

export interface SessionExercise {
  exerciseSlug: string;
  exerciseName: string;         // snapshot, so renames don't rewrite history
  sets: WorkoutSet[];
  restSeconds?: number;         // from the template: the rest timer after each ticked set
  notes?: string;
}

export interface WorkoutSession {
  _id?: ObjectId;
  userId: string;
  templateId?: string;          // absent for a quick workout
  name: string;                 // snapshot of the template name, or "Workout"
  date: string;                 // "YYYY-MM-DD", the user's local day (as in meal plans)
  startedAt: Date;
  finishedAt?: Date;            // absent while in progress
  exercises: SessionExercise[];
  notes?: string;
}

// ─── Daily activity ────────────────────────────────────────────────────────────

/** Where an activity record came from; each source keeps its own record per day. */
export type ActivitySource = "apple_health" | "app";

export interface ActivityWorkout {
  type: string;                 // e.g. "strength", "running", as the source names it
  start: Date;
  durationMinutes: number;
  calories?: number;            // not every source reports it
}

export interface DailyActivity {
  _id?: ObjectId;
  userId: string;
  date: string;                 // "YYYY-MM-DD", the user's local day (as in meal plans)
  source: ActivitySource;
  steps: number;
  activeCalories: number;
  workouts: ActivityWorkout[];
  receivedAt: Date;             // set by the server on every upsert
}

/** The part of a day's activity a source sends; the rest is set by the data layer. */
export type DailyActivityFields = Pick<DailyActivity, "steps" | "activeCalories" | "workouts">;

/** A personal token the Apple Health Shortcut sends instead of a sign-in. Only its hash is stored. */
export interface IngestToken {
  _id?: ObjectId;
  userId: string;
  name: string;                 // the user's label, e.g. "iPhone Shortcut"
  tokenHash: string;            // SHA-256 hex of the token, which is shown once and never stored
  createdAt: Date;
}
