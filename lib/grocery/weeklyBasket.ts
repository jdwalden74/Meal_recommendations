import { format, parseISO } from "date-fns";
import { MealPlanData, RecipeData, ShoppingListData } from "@/lib/datalayer";
import { emailEnabled } from "@/lib/email";
import { type ApprovalEmailOutcome, sendApprovalEmail } from "@/lib/grocery/approvalEmail";
import { buildBasket } from "@/lib/grocery/basket";
import type { MealPlan, ShoppingListItem } from "@/lib/interfaces";

// The weekly basket (docs/research/grocery-automation.md): one user's week plan → a basket saved
// as that week's shopping list → the approval email. Safe to run again, even overlapping: there is
// one list per week, and only one run can send it. A list whose email failed is sent next run.

export type WeeklyBasketOutcome = ApprovalEmailOutcome | "nothing_planned";

async function basketItems(userId: string, plan: MealPlan): Promise<ShoppingListItem[]> {
  const recipeIds = plan.days.flatMap((day) => day.meals.flatMap((meal) => (meal.recipeId ? [meal.recipeId] : [])));
  const recipes = recipeIds.length > 0 ? await new RecipeData().getRecipesByIds(userId, recipeIds) : [];
  return buildBasket(plan, recipes, []); // pantry staples come with B8
}

/** Builds the user's basket for the week starting weekStartDate and emails it for approval, once. */
export async function sendWeeklyBasket(userId: string, weekStartDate: string): Promise<WeeklyBasketOutcome> {
  if (!emailEnabled()) return "email_off";
  const lists = new ShoppingListData();
  let basket = await lists.getWeeklyBasket(userId, weekStartDate);
  if (!basket) {
    const plan = await new MealPlanData().getMealPlan(userId, weekStartDate);
    const items = plan ? await basketItems(userId, plan) : [];
    if (items.length === 0) return "nothing_planned";
    const name = `Groceries for the week of ${format(parseISO(weekStartDate), "MMM d")}`;
    basket = await lists.upsertWeeklyBasket(userId, weekStartDate, { name, items });
  }
  if (!basket || basket.approval) return "already_sent";
  return sendApprovalEmail(userId, basket);
}
