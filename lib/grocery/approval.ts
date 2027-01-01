import { ShoppingListData } from "@/lib/datalayer";
import { hashSecretToken, newSecretToken } from "@/lib/secretToken";

// Approving a basket by emailed link (docs/research/grocery-automation.md §5): the link carries a
// one-time token, only its hash is stored, and it stops working after 48 hours.

export const APPROVAL_TTL_HOURS = 48;
const APPROVAL_TTL_MS = APPROVAL_TTL_HOURS * 60 * 60 * 1000;

/** Sends the user's list for approval and returns the token for the link; null if it isn't theirs or was already sent. */
export async function issueApprovalToken(userId: string, listId: string): Promise<string | null> {
  const token = newSecretToken();
  const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS);
  const list = await new ShoppingListData().requestApproval(userId, listId, hashSecretToken(token), expiresAt);
  return list ? token : null;
}
