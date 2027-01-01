import type { ShoppingListItem } from "@/lib/interfaces";
import { ingredientLabel } from "@/lib/mealIngredients";

// Where an approved basket goes (docs/research/grocery-automation.md §5). The plain list always
// works; Instacart is offered only once INSTACART_API_KEY is set (docs/setup/instacart.md). The
// user always finishes checkout themselves.

export type GroceryResult =
  | { kind: "list" } // show or share the basket as a plain shopping list
  | { kind: "redirect"; url: string }; // open the store's page with the basket filled in

export interface GroceryProvider {
  id: string;
  name: string;
  prepare(title: string, items: ShoppingListItem[]): Promise<GroceryResult>;
}

export const plainListProvider: GroceryProvider = {
  id: "plain_list",
  name: "Shopping list",
  prepare: async () => ({ kind: "list" }),
};

const INSTACART_DEV_URL = "https://connect.dev.instacart.tools";
const PRODUCTS_LINK_PATH = "/idp/v1/products/products_link";
const INSTACART_TIMEOUT_MS = 10_000;

// Basket units → Instacart's units of measurement. A unit Instacart doesn't list (e.g. "clove")
// makes its quantity matching fail, so those items are sent by name only.
const INSTACART_UNITS: Record<string, string> = {
  "": "each",
  tsp: "teaspoon",
  tbsp: "tablespoon",
  cup: "cup",
  oz: "ounce",
  lb: "pound",
  can: "can",
};

/** One Instacart line item; the amount as we display it goes in `display_text`. */
function toLineItem(item: ShoppingListItem) {
  const { name, amount, unit } = item;
  if (amount <= 0) return { name };
  const display_text = ingredientLabel(item);
  if (!Object.hasOwn(INSTACART_UNITS, unit)) return { name, display_text };
  return { name, display_text, line_item_measurements: [{ quantity: amount, unit: INSTACART_UNITS[unit] }] };
}

export const instacartProvider: GroceryProvider = {
  id: "instacart",
  name: "Instacart",
  async prepare(title, items) {
    const apiKey = process.env.INSTACART_API_KEY;
    if (!apiKey) throw new Error("INSTACART_API_KEY is not set.");
    const apiUrl = process.env.INSTACART_API_URL || INSTACART_DEV_URL;
    const res = await fetch(`${apiUrl}${PRODUCTS_LINK_PATH}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ title, line_items: items.map(toLineItem) }),
      signal: AbortSignal.timeout(INSTACART_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Instacart returned ${res.status}: ${await res.text()}`);
    const { products_link_url } = await res.json();
    if (typeof products_link_url !== "string") throw new Error("Instacart returned no products_link_url.");
    return { kind: "redirect", url: products_link_url };
  },
};

/** The providers the user can pick from: the plain list, then Instacart once its key is set. */
export function groceryProviders(): GroceryProvider[] {
  return process.env.INSTACART_API_KEY ? [plainListProvider, instacartProvider] : [plainListProvider];
}
