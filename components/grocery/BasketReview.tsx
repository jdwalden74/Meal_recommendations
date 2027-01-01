"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type BasketView, type DecisionReply, decideBasket, loadBasket } from "@/lib/grocery/basketApi";
import type { ShoppingListItem } from "@/lib/interfaces";
import { ingredientLabel } from "@/lib/mealIngredients";

const LINK_UNUSABLE = "This link is invalid, already used or expired. Nothing will be ordered.";

/** An item as shown: with its amount, or just its name when the amount is unknown (0). */
export function itemLabel(item: ShoppingListItem): string {
  return item.amount > 0 ? ingredientLabel(item) : item.name;
}

/** The message after deciding, or null while the provider's page opens. */
export function decisionMessage({ decision, result, error }: DecisionReply): string | null {
  if (error) return error;
  if (decision === "rejected") return "Basket rejected. Nothing will be ordered.";
  if (result?.kind === "redirect") return null;
  return "Approved. Here's your shopping list.";
}

export function BasketItemList({ items }: { items: ShoppingListItem[] }) {
  if (items.length === 0) return <p className="text-slate-500">This basket is empty.</p>;
  return (
    <ul className="divide-y divide-slate-200 dark:divide-slate-800">
      {items.map((item) => (
        <li key={`${item.name}|${item.unit}`} className="py-2">
          {itemLabel(item)}
        </li>
      ))}
    </ul>
  );
}

/** Approve with one of the providers (the plain list reads as such), or reject. */
export function DecisionButtons({
  providers,
  busy,
  onDecide,
}: {
  providers: BasketView["providers"];
  busy: boolean;
  onDecide: (decision: "approve" | "reject", provider?: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {providers.map((provider) => (
        <Button
          key={provider.id}
          disabled={busy}
          onClick={() => onDecide("approve", provider.id)}
          className="bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          {provider.id === "plain_list" ? "Approve: use the shopping list" : `Approve: shop on ${provider.name}`}
        </Button>
      ))}
      <Button variant="outline" disabled={busy} onClick={() => onDecide("reject")}>
        Reject
      </Button>
    </div>
  );
}

/** The emailed review link's page: shows the week's basket; only a button press decides. */
export function BasketReview({ id, token }: { id: string; token: string }) {
  const [basket, setBasket] = useState<BasketView | null | undefined>(undefined); // undefined: loading
  const [busy, setBusy] = useState(false); // so a double tap can't send two decisions
  const [reply, setReply] = useState<DecisionReply | null>(null);

  useEffect(() => {
    loadBasket(id, token).then(setBasket);
  }, [id, token]);

  async function decide(decision: "approve" | "reject", provider?: string) {
    setBusy(true);
    const decided = await decideBasket(id, token, decision, provider);
    setBusy(false);
    setReply(decided);
    if (decided.result?.kind === "redirect") window.location.assign(decided.result.url);
  }

  if (basket === undefined) return <p className="text-slate-500">Loading your basket…</p>;
  if (basket === null) return <p className="text-slate-700 dark:text-slate-300">{LINK_UNUSABLE}</p>;

  const message = reply && decisionMessage(reply);
  // Once the link is used the buttons go, but the items stay: a fresh load would no longer show them.
  const undecided = !reply?.decision;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>{basket.name}</CardTitle>
        <CardDescription>
          {undecided ? `Approve by ${new Date(basket.expiresAt).toLocaleString()}, or nothing happens.` : "Decided."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {message && <p role="status" className="font-medium">{message}</p>}
        {reply?.result?.kind === "redirect" && (
          <p>
            Opening the store… <a href={reply.result.url} className="text-emerald-600 underline">Continue</a>
          </p>
        )}
        {reply?.decision !== "rejected" && <BasketItemList items={basket.items} />}
        {undecided && <DecisionButtons providers={basket.providers} busy={busy} onDecide={decide} />}
      </CardContent>
    </Card>
  );
}
