import { ShoppingListData } from "@/lib/datalayer";
import { groceryProviders } from "@/lib/grocery/providers";
import type { BasketDecision } from "@/lib/interfaces";
import { readJsonObject } from "@/lib/requestBody";
import { hashSecretToken } from "@/lib/secretToken";
import { isObjectId } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

// The basket review link from the approval email (docs/research/grocery-automation.md §5). There is
// no sign-in: the link's one-time token says whose basket it is. GET only reads, because email
// scanners open links; approving or rejecting is a POST from the review page.

type Params = { params: Promise<{ id: string }> };

const DECISIONS: Record<string, BasketDecision> = { approve: "approved", reject: "rejected" };

function notFound() {
  return NextResponse.json({ error: "This link is invalid, already used or expired." }, { status: 404 });
}

/** The token hash to look the list up by, or null when the id or token can't match any list. */
function tokenHashFor(id: string, token: unknown): string | null {
  return isObjectId(id) && typeof token === "string" && token !== "" ? hashSecretToken(token) : null;
}

// GET /api/basket/[id]?t=<token>   → { name, items, expiresAt, providers: [{ id, name }] }
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const tokenHash = tokenHashFor(id, req.nextUrl.searchParams.get("t"));
  const list = tokenHash && (await new ShoppingListData().getPendingApproval(id, tokenHash));
  if (!list) return notFound();

  const providers = groceryProviders().map(({ id, name }) => ({ id, name }));
  const basket = { name: list.name, items: list.items, expiresAt: list.approval?.expiresAt, providers };
  // The URL holds the token: keep it out of HTTP caches (the service worker skips it too).
  return NextResponse.json(basket, { headers: { "Cache-Control": "no-store" } });
}

// POST /api/basket/[id]   Body: { token, decision: "approve" | "reject", provider }
// Approving needs a provider from GET's list and returns { decision, result } with what it prepared;
// rejecting returns { decision }. Either way the link stops working.
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;

  const decision = typeof body.decision === "string" && Object.hasOwn(DECISIONS, body.decision) ? DECISIONS[body.decision] : null;
  if (!decision) return NextResponse.json({ error: "decision must be approve or reject." }, { status: 400 });
  const provider = groceryProviders().find((candidate) => candidate.id === body.provider);
  if (decision === "approved" && !provider) {
    return NextResponse.json({ error: "provider must be one of the basket's providers." }, { status: 400 });
  }

  const tokenHash = tokenHashFor(id, body.token);
  const list = tokenHash && (await new ShoppingListData().decideApproval(id, tokenHash, decision));
  if (!list) return notFound();
  if (decision === "rejected" || !provider) return NextResponse.json({ decision });

  try {
    return NextResponse.json({ decision, result: await provider.prepare(list.name, list.items) });
  } catch (err) {
    console.error(`[basket] ${provider.name} failed:`, err);
    return NextResponse.json(
      { decision, error: `${provider.name} is unavailable right now. Your basket is approved: use the shopping list.` },
      { status: 502 }
    );
  }
}
