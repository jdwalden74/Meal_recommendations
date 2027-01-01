import { ShoppingListData } from "@/lib/datalayer";
import { type Email, emailEnabled, escapeHtml, sendEmail } from "@/lib/email";
import { APPROVAL_TTL_HOURS, issueApprovalToken } from "@/lib/grocery/approval";
import { itemLabel } from "@/lib/grocery/basket";
import type { ShoppingList } from "@/lib/interfaces";
import { hashSecretToken } from "@/lib/secretToken";

// The weekly approval email (docs/research/grocery-automation.md §5): the basket and a link to the
// review page. The link only opens the page; approving takes a button press there.

/** The review page's address for this token, on the app's public URL. */
function reviewLink(appUrl: string, listId: string, token: string): string {
  const url = new URL(`/basket/${listId}/review`, appUrl);
  url.searchParams.set("t", token);
  return url.href;
}

const itemCount = (count: number) => (count === 1 ? "1 item" : `${count} items`);

/** The email for a basket; item names are escaped in the HTML. */
function approvalEmail(to: string, list: ShoppingList, link: string): Email {
  const lines = list.items.map(itemLabel);
  const expiry = `The link works once and expires in ${APPROVAL_TTL_HOURS} hours. If you do nothing, nothing is ordered.`;
  const text = [
    `Your grocery basket "${list.name}" is ready (${itemCount(lines.length)}):`,
    "",
    ...lines.map((line) => `- ${line}`),
    "",
    `Review and approve it: ${link}`,
    "",
    expiry,
  ].join("\n");
  const html = [
    `<p>Your grocery basket <strong>${escapeHtml(list.name)}</strong> is ready (${itemCount(lines.length)}):</p>`,
    `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
    `<p><a href="${escapeHtml(link)}">Review and approve your basket</a></p>`,
    `<p>${expiry}</p>`,
  ].join("\n");
  return { to, subject: `Approve your grocery basket: ${list.name}`, html, text };
}

export type ApprovalEmailOutcome = "email_off" | "already_sent" | "sent";

/**
 * Sends the user's list for approval by email, once. No token is issued while email is off; a list
 * already sent (or not the user's) is left alone. Throws when sending fails, withdrawing the approval.
 */
export async function sendApprovalEmail(userId: string, list: ShoppingList): Promise<ApprovalEmailOutcome> {
  if (!emailEnabled()) return "email_off";
  const appUrl = process.env.NEXTAUTH_URL;
  if (!appUrl) throw new Error("NEXTAUTH_URL is not set.");
  const listId = String(list._id);
  const token = await issueApprovalToken(userId, listId);
  if (!token) return "already_sent";
  try {
    await sendEmail(approvalEmail(userId, list, reviewLink(appUrl, listId, token)));
  } catch (err) {
    await new ShoppingListData().cancelApproval(userId, listId, hashSecretToken(token));
    throw err;
  }
  return "sent";
}
