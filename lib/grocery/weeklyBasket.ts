import { format, parseISO } from "date-fns";
import { MealPlanData, RecipeData, ShoppingListData } from "@/lib/datalayer";
import { emailEnabled } from "@/lib/email";
import { sendApprovalEmail } from "@/lib/grocery/approvalEmail";
import { buildBasket } from "@/lib/grocery/basket";
import type { MealPlan, ShoppingList } from "@/lib/interfaces";

// The weekly basket (docs/research/grocery-automation.md): one user's week plan → a basket saved
// as a shopping list → the approval email. Safe to run again: a basket already sent is never re-sent,
// and one whose email failed or was off is sent then, without building a second list.

export type WeeklyBasketOutcome = "email_off" | "nothing_planned" | "already_sent" | "sent";

async function createBasket(userId: string, weekStartDate: string, plan: MealPlan): Promise<ShoppingList | null> {
  const recipeIds = plan.days.flatMap((day) => day.meals.flatMap((meal) => (meal.recipeId ? [meal.recipeId] : [])));
  const recipes = recipeIds.length > 0 ? await new RecipeData().getRecipesByIds(userId, recipeIds) : [];
  const items = buildBasket(plan, recipes, []); // pantry staples come with B8
  if (items.length === 0) return null;

  const basket = { userId, name: `Groceries for the week of ${format(parseISO(weekStartDate), "MMM d")}`, items, weekStartDate };
  const { insertedId } = await new ShoppingListData().createList(basket);
  return { ...basket, _id: insertedId, createdAt: new Date(), updatedAt: new Date() };
}

/** Builds the user's basket for the week starting weekStartDate and emails it for approval, once. */
export async function sendWeeklyBasket(userId: string, weekStartDate: string): Promise<WeeklyBasketOutcome> {
  if (!emailEnabled()) return "email_off";
  const existing = await new ShoppingListData().getWeeklyBasket(userId, weekStartDate);
  if (existing?.approval) return "already_sent";

  let basket: ShoppingList | null = existing;
  if (!basket) {
    const plan = await new MealPlanData().getMealPlan(userId, weekStartDate);
    basket = plan && (await createBasket(userId, weekStartDate, plan));
  }
  if (!basket) return "nothing_planned";
  await sendApprovalEmail(userId, basket);
  return "sent";
}
