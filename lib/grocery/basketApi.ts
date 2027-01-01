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

// Also for replies that aren't JSON, e.g. a server error page: either way, trying again may work.
const UNREACHABLE = "Couldn't reach the app. Check your connection and try again.";

/** The basket awaiting approval, or the error to show (the server's, e.g. for a used link). */
export async function loadBasket(id: string, token: string): Promise<BasketView | { error: string }> {
  try {
    const res = await fetch(`/api/basket/${id}?t=${encodeURIComponent(token)}`);
    const body = await res.json();
    return res.ok ? body : { error: body.error ?? UNREACHABLE };
  } catch {
    return { error: UNREACHABLE };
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
    return { error: UNREACHABLE };
  }
}
