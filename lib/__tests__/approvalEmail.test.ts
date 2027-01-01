import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShoppingList } from "@/lib/interfaces";
import { hashSecretToken } from "@/lib/secretToken";

// MongoDB is mocked and Resend is a stubbed fetch.

const lists = vi.hoisted(() => ({ requestApproval: vi.fn(), cancelApproval: vi.fn() }));

vi.mock("@/lib/datalayer", () => ({
  ShoppingListData: function ShoppingListData() {
    return lists;
  },
}));

import { sendApprovalEmail } from "@/lib/grocery/approvalEmail";

const USER = "user@example.com";
const ID = "64b7f0c2a1b2c3d4e5f60718";

const list = {
  _id: ID,
  userId: USER,
  name: "Week of Jan 4",
  items: [
    { name: "flour", amount: 2, unit: "cup", checked: false },
    { name: "cilantro", amount: 0, unit: "", checked: false },
  ],
} as unknown as ShoppingList;

const fetchMock = vi.fn();

/** The email sent to Resend. */
const sent = () => JSON.parse(fetchMock.mock.calls[0][1].body);

/** The token in the sent email's review link, checked to be the one whose hash was stored. */
function sentToken(): string {
  const link = sent().text.match(/Review and approve it: (\S+)/)[1];
  const url = new URL(link);
  expect(`${url.origin}${url.pathname}`).toBe(`https://meals.example.com/basket/${ID}/review`);
  return url.searchParams.get("t")!;
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "email-1" })));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("EMAIL_FROM", "Meal Planner <basket@mail.example.com>");
  vi.stubEnv("NEXTAUTH_URL", "https://meals.example.com");
  lists.requestApproval.mockResolvedValue({ _id: ID });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("sendApprovalEmail", () => {
  it("emails the user a review link whose token's hash was stored", async () => {
    expect(await sendApprovalEmail(USER, list)).toBe("sent");

    expect(sent().to).toEqual([USER]);
    expect(sent().subject).toBe("Approve your grocery basket: Week of Jan 4");
    const [userId, listId, tokenHash] = lists.requestApproval.mock.calls[0];
    expect([userId, listId, tokenHash]).toEqual([USER, ID, hashSecretToken(sentToken())]);
  });

  it("lists the items and says what happens if nobody approves, in the text", async () => {
    await sendApprovalEmail(USER, list);

    expect(sent().text).toContain('Your grocery basket "Week of Jan 4" is ready (2 items):\n\n- 2 cup flour\n- cilantro\n');
    expect(sent().text).toContain("The link works once and expires in 48 hours. If you do nothing, nothing is ordered.");
  });

  it("escapes the basket's name and items in the HTML, and links the review page", async () => {
    const risky = { ...list, name: "<Week>", items: [{ name: `<img src=x onerror="alert(1)">`, amount: 1, unit: "", checked: false }] };

    await sendApprovalEmail(USER, risky as ShoppingList);

    const { html } = sent();
    expect(html).toContain("<strong>&lt;Week&gt;</strong>");
    expect(html).toContain("<li>1 &lt;img src=x onerror=&quot;alert(1)&quot;&gt;</li>");
    expect(html).not.toContain("<img");
    expect(html).toContain(`<a href="https://meals.example.com/basket/${ID}/review?t=`);
  });

  it("issues no token and sends nothing when email is off", async () => {
    vi.stubEnv("RESEND_API_KEY", "");

    expect(await sendApprovalEmail(USER, list)).toBe("email_off");
    expect(lists.requestApproval).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says 1 item, not 1 items", async () => {
    await sendApprovalEmail(USER, { ...list, items: [list.items[0]] } as ShoppingList);
    expect(sent().text).toContain("is ready (1 item):");
  });

  it("withdraws the approval and rethrows when the email can't be sent, so it can be sent again", async () => {
    fetchMock.mockResolvedValueOnce(new Response("domain not verified", { status: 403 }));

    await expect(sendApprovalEmail(USER, list)).rejects.toThrow("Resend returned 403");
    expect(lists.cancelApproval).toHaveBeenCalledWith(USER, ID, hashSecretToken(sentToken()));
  });

  it("leaves the approval pending once the email is sent", async () => {
    await sendApprovalEmail(USER, list);
    expect(lists.cancelApproval).not.toHaveBeenCalled();
  });

  it("sends nothing when another run already sent the list (or it isn't the user's)", async () => {
    lists.requestApproval.mockResolvedValueOnce(null);

    expect(await sendApprovalEmail(USER, list)).toBe("already_sent");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws without issuing a token or sending when NEXTAUTH_URL is not set", async () => {
    vi.stubEnv("NEXTAUTH_URL", "");

    await expect(sendApprovalEmail(USER, list)).rejects.toThrow("NEXTAUTH_URL is not set.");
    expect(lists.requestApproval).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
