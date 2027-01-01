import { describe, expect, it } from "vitest";
import { buildBasket, itemLabel } from "@/lib/grocery/basket";
import type { DayMeals, Meal, MealPlan, Recipe, RecipeIngredient } from "@/lib/interfaces";

const ing = (amount: number, unit: string, name: string): RecipeIngredient => ({ name, amount, unit });

const recipe = (id: string, ingredients: RecipeIngredient[], servings = 2): Recipe =>
  ({ _id: id, title: id, ingredients, servings }) as unknown as Recipe;

const meal = (changes: Partial<Meal>): Meal => ({
  id: "m",
  name: "Meal",
  type: "dinner",
  time: "",
  image: "",
  nutrition: { calories: 0, protein: 0, carbs: 0, fat: 0 },
  ...changes,
});

const plan = (...days: Meal[][]): MealPlan => ({
  userId: "user@example.com",
  weekStartDate: "2026-12-28",
  days: days.map((meals, i): DayMeals => ({ date: `2026-12-${28 + i}`, status: "planned", meals })),
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

/** The basket for one recipe-linked meal per recipe, as "amount unit name" strings. */
function basketOf(recipes: Recipe[], pantry: string[] = []): string[] {
  const meals = recipes.map((r) => meal({ recipeId: String(r._id) }));
  return buildBasket(plan(meals), recipes, pantry).map(({ amount, unit, name }) => `${amount} ${unit} ${name}`);
}

describe("buildBasket: merging and units", () => {
  it.each([
    ["sums the same unit across meals", [ing(2, "cup", "flour")], [ing(1, "cup", "flour")], ["3 cup flour"]],
    ["converts spoons and cups to one unit", [ing(2, "tbsp", "olive oil")], [ing(0.25, "cup", "olive oil")], ["6 tbsp olive oil"]],
    ["moves up to the larger unit once it's filled", [ing(2, "tsp", "cumin")], [ing(1, "tsp", "cumin")], ["1 tbsp cumin"]],
    ["shows fluid ounces as spoons", [ing(1, "fl oz", "soy sauce")], [ing(1, "fl oz", "soy sauce")], ["4 tbsp soy sauce"]],
    ["converts ounces and pounds", [ing(8, "oz", "chicken")], [ing(1, "lb", "chicken")], ["1.5 lb chicken"]],
    ["keeps small weights in ounces", [ing(3, "oz", "feta")], [ing(1, "oz", "feta")], ["4 oz feta"]],
    ["matches names and units ignoring case and spaces", [ing(1, "Cup", "Rice ")], [ing(1, "cup", "rice")], ["2 cup Rice"]],
    ["sums counted units of the same kind", [ing(2, "clove", "garlic")], [ing(1, "clove", "garlic")], ["3 clove garlic"]],
    ["sums plain counts", [ing(2, "", "eggs")], [ing(3, "", "eggs")], ["5  eggs"]],
    ["keeps units that don't convert apart", [ing(1, "cup", "beans")], [ing(1, "can", "beans"), ing(2, "oz", "beans")],
      ["1 can beans", "1 cup beans", "2 oz beans"]],
    ["keeps an unknown unit as given", [ing(1, "bunch", "cilantro")], [ing(1, "bunch", "cilantro")], ["2 bunch cilantro"]],
    ["rounds to 2 decimals", [ing(1, "cup", "milk")], [ing(1, "tsp", "milk")], ["1.02 cup milk"]],
    ["merges plural and long unit names", [ing(1, "cup", "flour")], [ing(2, "Cups", "flour"), ing(1, "tablespoons", "flour")],
      ["3.06 cup flour"]],
    ["merges pounds written as lbs", [ing(1, "lbs", "beef")], [ing(8, "ounces", "beef")], ["1.5 lb beef"]],
    ["merges plural counted units", [ing(1, "clove", "garlic")], [ing(2, "cloves", "garlic")], ["3 clove garlic"]],
    ["treats pieces as a plain count", [ing(2, "", "eggs")], [ing(1, "piece", "eggs")], ["3  eggs"]],
  ])("%s", (_label, first, second, expected) => {
    expect(basketOf([recipe("a", first), recipe("b", second)])).toEqual(expected);
  });
});

describe("buildBasket: the week's meals", () => {
  it("is empty for an empty plan or days without meals", () => {
    expect(buildBasket(plan(), [], [])).toEqual([]);
    expect(buildBasket(plan([], []), [], [])).toEqual([]);
  });

  it("returns unchecked shopping-list items sorted by name", () => {
    expect(buildBasket(plan([meal({ recipeId: "a" })]), [recipe("a", [ing(1, "", "zucchini"), ing(2, "lb", "apples")])], [])).toEqual([
      { name: "apples", amount: 2, unit: "lb", checked: false },
      { name: "zucchini", amount: 1, unit: "", checked: false },
    ]);
  });

  it("scales a recipe to the servings the meal is planned for", () => {
    const pasta = recipe("a", [ing(1, "cup", "pasta")], 2);
    const meals = [meal({ recipeId: "a", servings: 4 }), meal({ recipeId: "a" })];
    expect(buildBasket(plan(meals), [pasta], [])).toEqual([{ name: "pasta", amount: 3, unit: "cup", checked: false }]);
  });

  it("lists free-text meal ingredients once each with amount 0 (unknown)", () => {
    const meals = [meal({ ingredients: ["Spinach", "tofu"] }), meal({ ingredients: ["spinach"] })];
    expect(buildBasket(plan(meals, []), [], [])).toEqual([
      { name: "Spinach", amount: 0, unit: "", checked: false },
      { name: "tofu", amount: 0, unit: "", checked: false },
    ]);
  });

  it("drops a free-text ingredient that a recipe already gives an amount for", () => {
    const meals = [meal({ ingredients: ["rice"] }), meal({ recipeId: "a" })];
    expect(buildBasket(plan(meals), [recipe("a", [ing(1, "cup", "Rice")])], [])).toEqual([
      { name: "Rice", amount: 1, unit: "cup", checked: false },
    ]);
  });

  it("uses a chat meal's structured ingredient amounts", () => {
    const meals = [
      meal({ ingredients: ["1 cup rice"], ingredientAmounts: [ing(1, "cup", "rice")] }),
      meal({ ingredients: ["0.5 cup rice"], ingredientAmounts: [ing(0.5, "cup", "rice")] }),
    ];
    expect(buildBasket(plan(meals), [], [])).toEqual([{ name: "rice", amount: 1.5, unit: "cup", checked: false }]);
  });

  it("uses a meal's free-text ingredients when its recipe isn't found", () => {
    const meals = [meal({ recipeId: "deleted", ingredients: ["lentils"] })];
    expect(buildBasket(plan(meals), [], [])).toEqual([{ name: "lentils", amount: 0, unit: "", checked: false }]);
  });
});

describe("buildBasket: blank names", () => {
  it("skips ingredients with no name, like an empty recipe-form row", () => {
    expect(basketOf([recipe("a", [ing(1, "", " "), ing(1, "cup", "rice")])])).toEqual(["1 cup rice"]);
  });
});

describe("buildBasket: pantry staples", () => {
  it("leaves out pantry items, ignoring case, from recipes and free text alike", () => {
    const meals = [meal({ recipeId: "a" }), meal({ ingredients: ["Olive Oil", "basil"] })];
    const recipes = [recipe("a", [ing(1, "tsp", "salt"), ing(1, "cup", "tomatoes")])];
    expect(buildBasket(plan(meals), recipes, [" Salt", "olive oil"]).map((item) => item.name)).toEqual(["basil", "tomatoes"]);
  });
});

describe("itemLabel", () => {
  it.each([
    [{ name: "flour", amount: 2, unit: "cup", checked: false }, "2 cup flour"],
    [{ name: "eggs", amount: 3, unit: "", checked: false }, "3 eggs"],
    [{ name: "cilantro", amount: 0, unit: "", checked: false }, "cilantro"],
  ])("shows %j as %s", (item, label) => {
    expect(itemLabel(item)).toBe(label);
  });
});
