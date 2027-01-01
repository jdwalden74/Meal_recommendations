import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BasketItemList, DecisionButtons, decisionMessage, itemLabel } from "@/components/grocery/BasketReview";

const item = (amount: number, unit: string, name: string) => ({ name, amount, unit, checked: false });

describe("itemLabel", () => {
  it.each([
    [item(2, "cup", "flour"), "2 cup flour"],
    [item(3, "", "eggs"), "3 eggs"],
    [item(0, "", "cilantro"), "cilantro"],
  ])("shows %j as %s", (basketItem, label) => {
    expect(itemLabel(basketItem)).toBe(label);
  });
});

describe("decisionMessage", () => {
  it.each([
    ["an error, even once decided", { decision: "approved" as const, error: "Instacart is unavailable" }, "Instacart is unavailable"],
    ["a rejection", { decision: "rejected" as const }, "Basket rejected. Nothing will be ordered."],
    ["approval with the plain list", { decision: "approved" as const, result: { kind: "list" as const } }, "Approved. Here's your shopping list."],
    ["approval that opens the store's page", { decision: "approved" as const, result: { kind: "redirect" as const, url: "https://x.test" } }, null],
  ])("for %s", (_case, reply, message) => {
    expect(decisionMessage(reply)).toBe(message);
  });
});

describe("BasketItemList", () => {
  it("lists every item with its amount", () => {
    const html = renderToStaticMarkup(<BasketItemList items={[item(2, "cup", "flour"), item(0, "", "cilantro")]} />);
    expect(html).toMatch(/<li[^>]*>2 cup flour<\/li><li[^>]*>cilantro<\/li>/);
  });

  it("says when the basket is empty", () => {
    expect(renderToStaticMarkup(<BasketItemList items={[]} />)).toContain("This basket is empty.");
  });
});

describe("DecisionButtons", () => {
  const providers = [
    { id: "plain_list", name: "Shopping list" },
    { id: "instacart", name: "Instacart" },
  ];

  it("offers approval with each provider, then reject", () => {
    const html = renderToStaticMarkup(<DecisionButtons providers={providers} busy={false} onDecide={vi.fn()} />);
    expect(html).toMatch(/>Approve: use the shopping list<[^]*>Approve: shop on Instacart<[^]*>Reject</);
    expect(html).not.toContain(`disabled=""`);
  });

  it("disables every button while a decision is being sent", () => {
    const html = renderToStaticMarkup(<DecisionButtons providers={providers} busy onDecide={vi.fn()} />);
    expect(html.match(/disabled=""/g)).toHaveLength(3);
  });
});
