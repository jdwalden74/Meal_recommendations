import type { RecipeIngredient } from "@/lib/interfaces";

export type MealStatus = 'planned' | 'in-progress' | 'none';

export interface NutritionalInfo {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sodium?: number;
}

export interface Meal {
  id: string;
  name: string;
  type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  time: string;
  image: string;
  description?: string;
  nutrition: NutritionalInfo;
  ingredients?: string[];
  ingredientAmounts?: RecipeIngredient[];
  rating?: number;
  recipeId?: string;
  skipped?: boolean;
  skippedAt?: string;
}

export interface DayMeals {
  date: Date;
  status: MealStatus;
  meals: Meal[];
}

export type CalendarViewType = 'month' | 'week';
