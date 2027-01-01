import type { GroceryResult } from "@/lib/grocery/providers";
import type { BasketDecision, ShoppingListItem } from "@/lib/interfaces";

// Client calls for the basket review page (app/api/basket/[id]). The link's token goes with each.

export interface BasketView {
  name: string;
  items: ShoppingListItem[];
  expiresAt: string;
  providers: { id: string; name: string }[];
}

/** What deciding gave: the decision once recorded, the provider's result, and any error to show. */
export interface DecisionReply {
  decision?: BasketDecision;
  result?: GroceryResult;
  error?: string;
}

const OFFLINE = "Couldn't reach the app. Check your connection and try again.";

/** The basket awaiting approval, or null when the link is invalid, used, expired or unreachable. */
export async function loadBasket(id: string, token: string): Promise<BasketView | null> {
  try {
    const res = await fetch(`/api/basket/${id}?t=${encodeURIComponent(token)}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Approves (with a provider) or rejects the basket. */
export async function decideBasket(
  id: string,
  token: string,
  decision: "approve" | "reject",
  provider?: string
): Promise<DecisionReply> {
  try {
    const res = await fetch(`/api/basket/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, decision, provider }),
    });
    return await res.json();
  } catch {
    return { error: OFFLINE };
  }
}
