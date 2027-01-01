import type { MealPlan, Recipe, RecipeIngredient, ShoppingListItem } from "@/lib/interfaces";
import { ingredientLabel } from "@/lib/mealIngredients";

// The weekly grocery basket (docs/research/grocery-automation.md §4): every meal's ingredients
// for one week merged into one list. Cookbook recipes and chat meals' `ingredientAmounts` give
// amounts and units; older meals have only free-text ingredients, which give just a name, so they
// appear with amount 0, meaning "amount unknown". Pantry staples are left out.

/** Units of one kind, each as a multiple of the kind's smallest unit. */
interface UnitFamily {
  toBase: Record<string, number>;
  /** Units the merged amount may be shown in, largest first. */
  display: string[];
}

const UNIT_FAMILIES: UnitFamily[] = [
  // Volume in teaspoons. "fl oz" is accepted but not shown: cooks measure in spoons and cups.
  { toBase: { tsp: 1, tbsp: 3, "fl oz": 6, cup: 48 }, display: ["cup", "tbsp", "tsp"] },
  // Weight in ounces.
  { toBase: { oz: 1, lb: 16 }, display: ["lb", "oz"] },
];

// Other spellings of a unit (cookbook units are free text) → the name used above. "piece" is a
// plain count, the same as no unit.
const UNIT_ALIASES: Record<string, string> = {
  teaspoon: "tsp", teaspoons: "tsp",
  tablespoon: "tbsp", tablespoons: "tbsp",
  cups: "cup",
  "fluid ounce": "fl oz", "fluid ounces": "fl oz",
  ounce: "oz", ounces: "oz",
  lbs: "lb", pound: "lb", pounds: "lb",
  cloves: "clove", cans: "can", pinches: "pinch",
  piece: "", pieces: "",
};

const UNKNOWN_AMOUNT = 0;
const AMOUNT_DECIMALS = 2;

/** One ingredient line, merged by name and by unit family (or exact unit when it has none). */
interface Line {
  name: string;
  family?: UnitFamily;
  unit: string;
  amount: number; // in the family's base unit, or in `unit`
}

const keyOf = (text: string) => text.trim().toLowerCase();

function familyOf(unit: string): UnitFamily | undefined {
  return UNIT_FAMILIES.find((family) => Object.hasOwn(family.toBase, unit));
}

/** A recipe's ingredients for the servings the meal is planned for. */
function scaledIngredients(recipe: Recipe, servings: number | undefined): RecipeIngredient[] {
  const factor = (servings ?? recipe.servings) / recipe.servings;
  return recipe.ingredients.map((ingredient) => ({ ...ingredient, amount: ingredient.amount * factor }));
}

/** Every ingredient of the week's meals, structured when the meal is linked to a recipe. */
function weekIngredients(plan: MealPlan, recipes: Recipe[]): RecipeIngredient[] {
  const recipesById = new Map(recipes.map((recipe) => [String(recipe._id), recipe]));
  return plan.days.flatMap((day) =>
    day.meals.flatMap((meal) => {
      const recipe = meal.recipeId ? recipesById.get(meal.recipeId) : undefined;
      if (recipe) return scaledIngredients(recipe, meal.servings);
      if (meal.ingredientAmounts) return meal.ingredientAmounts;
      return (meal.ingredients ?? []).map((name) => ({ name, amount: UNKNOWN_AMOUNT, unit: "" }));
    })
  );
}

/** The amount in the largest display unit it fills at least once (the smallest unit otherwise). */
function displayAmount({ family, unit, amount }: Line): { amount: number; unit: string } {
  if (!family) return { amount, unit };
  const shown = family.display.find((candidate) => amount >= family.toBase[candidate]) ?? family.display.at(-1)!;
  return { amount: amount / family.toBase[shown], unit: shown };
}

const rounded = (amount: number) => Number(amount.toFixed(AMOUNT_DECIMALS));

/**
 * One week's basket: same ingredient (by name, ignoring case) in convertible units is summed,
 * other units stay as separate items, pantry staples are dropped. Sorted by name.
 */
export function buildBasket(plan: MealPlan, recipes: Recipe[], pantry: string[]): ShoppingListItem[] {
  const pantryKeys = new Set(pantry.map(keyOf));
  const lines = new Map<string, Line>();
  const amountless = new Map<string, string>(); // name key → display name, for free-text ingredients

  for (const { name, amount, unit } of weekIngredients(plan, recipes)) {
    const nameKey = keyOf(name);
    if (nameKey === "" || pantryKeys.has(nameKey)) continue;
    if (amount === UNKNOWN_AMOUNT) {
      if (!amountless.has(nameKey)) amountless.set(nameKey, name.trim());
      continue;
    }
    const unitKey = UNIT_ALIASES[keyOf(unit)] ?? keyOf(unit);
    const family = familyOf(unitKey);
    const lineKey = `${nameKey}|${family ? family.display[0] : unitKey}`;
    const line = lines.get(lineKey) ?? { name: name.trim(), family, unit: family ? "" : unitKey, amount: 0 };
    line.amount += family ? amount * family.toBase[unitKey] : amount;
    lines.set(lineKey, line);
  }

  const measuredNames = new Set([...lines.values()].map((line) => keyOf(line.name)));
  const items: ShoppingListItem[] = [
    ...[...lines.values()].map((line) => {
      const { amount, unit } = displayAmount(line);
      return { name: line.name, amount: rounded(amount), unit, checked: false };
    }),
    ...[...amountless]
      .filter(([nameKey]) => !measuredNames.has(nameKey))
      .map(([, name]) => ({ name, amount: UNKNOWN_AMOUNT, unit: "", checked: false })),
  ];
  return items.sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit));
}

/** A basket item as shown: with its amount, or just its name when the amount is unknown. */
export function itemLabel(item: ShoppingListItem): string {
  return item.amount === UNKNOWN_AMOUNT ? item.name : ingredientLabel(item);
}
