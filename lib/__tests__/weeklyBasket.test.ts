import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Meal, MealPlan } from "@/lib/interfaces";

// MongoDB and the email are mocked; the basket itself is built for real.

const mocks = vi.hoisted(() => ({
  lists: { getWeeklyBasket: vi.fn(), upsertWeeklyBasket: vi.fn() },
  plans: { getMealPlan: vi.fn() },
  recipes: { getRecipesByIds: vi.fn() },
  sendApprovalEmail: vi.fn(),
}));

vi.mock("@/lib/datalayer", () => ({
  ShoppingListData: function ShoppingListData() {
    return mocks.lists;
  },
  MealPlanData: function MealPlanData() {
    return mocks.plans;
  },
  RecipeData: function RecipeData() {
    return mocks.recipes;
  },
}));
vi.mock("@/lib/grocery/approvalEmail", () => ({ sendApprovalEmail: mocks.sendApprovalEmail }));

import { sendWeeklyBasket } from "@/lib/grocery/weeklyBasket";

const USER = "user@example.com";
const WEEK = "2027-01-03";
const LIST_ID = "list-1";

const meal = (changes: Partial<Meal>): Meal => ({
  id: "m",
  name: "Meal",
  type: "dinner",
  time: "",
  image: "",
  nutrition: { calories: 0, protein: 0, carbs: 0, fat: 0 },
  ...changes,
});

const plan = (...meals: Meal[]): MealPlan => ({
  userId: USER,
  weekStartDate: WEEK,
  days: [{ date: WEEK, status: "planned", meals }],
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const pancakes = { _id: "r1", title: "Pancakes", servings: 2, ingredients: [{ name: "flour", amount: 1, unit: "cup" }] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "re_test");
  mocks.lists.getWeeklyBasket.mockResolvedValue(null);
  mocks.lists.upsertWeeklyBasket.mockImplementation(async (userId, weekStartDate, basket) => ({ _id: LIST_ID, userId, weekStartDate, ...basket }));
  mocks.plans.getMealPlan.mockResolvedValue(plan(meal({ recipeId: "r1", servings: 4 }), meal({ ingredients: ["basil"] })));
  mocks.recipes.getRecipesByIds.mockResolvedValue([pancakes]);
  mocks.sendApprovalEmail.mockResolvedValue("sent");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sendWeeklyBasket", () => {
  it("builds the week's basket from the plan and its recipes, saves it and emails it", async () => {
    expect(await sendWeeklyBasket(USER, WEEK)).toBe("sent");

    expect(mocks.plans.getMealPlan).toHaveBeenCalledWith(USER, WEEK);
    expect(mocks.recipes.getRecipesByIds).toHaveBeenCalledWith(USER, ["r1"]);
    const basket = {
      name: "Groceries for the week of Jan 3",
      items: [
        { name: "basil", amount: 0, unit: "", checked: false },
        { name: "flour", amount: 2, unit: "cup", checked: false },
      ],
    };
    expect(mocks.lists.upsertWeeklyBasket).toHaveBeenCalledWith(USER, WEEK, basket);
    expect(mocks.sendApprovalEmail).toHaveBeenCalledWith(USER, { _id: LIST_ID, userId: USER, weekStartDate: WEEK, ...basket });
  });

  it("doesn't look up recipes when no meal is linked to one", async () => {
    mocks.plans.getMealPlan.mockResolvedValueOnce(plan(meal({ ingredients: ["basil"] })));
    await sendWeeklyBasket(USER, WEEK);
    expect(mocks.recipes.getRecipesByIds).not.toHaveBeenCalled();
  });

  it.each([
    ["approval is pending", "pending"],
    ["it was approved", "approved"],
    ["it was rejected", "rejected"],
  ])("never sends the week's basket again once %s", async (_case, status) => {
    mocks.lists.getWeeklyBasket.mockResolvedValueOnce({ _id: LIST_ID, approval: { status } });

    expect(await sendWeeklyBasket(USER, WEEK)).toBe("already_sent");
    expect(mocks.lists.upsertWeeklyBasket).not.toHaveBeenCalled();
    expect(mocks.sendApprovalEmail).not.toHaveBeenCalled();
  });

  it("sends nothing when an overlapping run saved the week's list and sent it first", async () => {
    mocks.lists.upsertWeeklyBasket.mockResolvedValueOnce({ _id: LIST_ID, approval: { status: "pending" } });

    expect(await sendWeeklyBasket(USER, WEEK)).toBe("already_sent");
    expect(mocks.sendApprovalEmail).not.toHaveBeenCalled();
  });

  it("passes on that an overlapping run claimed the send in between", async () => {
    mocks.sendApprovalEmail.mockResolvedValueOnce("already_sent");
    expect(await sendWeeklyBasket(USER, WEEK)).toBe("already_sent");
  });

  it("sends an unsent basket saved earlier (e.g. its email failed) without building another", async () => {
    const saved = { _id: LIST_ID, userId: USER, name: "Groceries for the week of Jan 3", items: [], weekStartDate: WEEK };
    mocks.lists.getWeeklyBasket.mockResolvedValueOnce(saved);

    expect(await sendWeeklyBasket(USER, WEEK)).toBe("sent");
    expect(mocks.lists.upsertWeeklyBasket).not.toHaveBeenCalled();
    expect(mocks.sendApprovalEmail).toHaveBeenCalledWith(USER, saved);
  });

  it.each([
    ["there is no plan for the week", null],
    ["the plan has nothing to buy", plan(meal({}))],
  ])("saves and sends nothing when %s", async (_case, weekPlan) => {
    mocks.plans.getMealPlan.mockResolvedValueOnce(weekPlan);

    expect(await sendWeeklyBasket(USER, WEEK)).toBe("nothing_planned");
    expect(mocks.lists.upsertWeeklyBasket).not.toHaveBeenCalled();
    expect(mocks.sendApprovalEmail).not.toHaveBeenCalled();
  });

  it("does nothing at all while email is off", async () => {
    vi.stubEnv("RESEND_API_KEY", "");

    expect(await sendWeeklyBasket(USER, WEEK)).toBe("email_off");
    expect(mocks.lists.getWeeklyBasket).not.toHaveBeenCalled();
    expect(mocks.lists.upsertWeeklyBasket).not.toHaveBeenCalled();
  });

  it("lets an email failure through", async () => {
    mocks.sendApprovalEmail.mockRejectedValueOnce(new Error("Resend returned 500"));
    await expect(sendWeeklyBasket(USER, WEEK)).rejects.toThrow("Resend returned 500");
  });
});
