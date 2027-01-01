import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { data, expectNoDataAccess, unparseableBodies } from "./routeTestUtils";
import { hashSecretToken } from "@/lib/secretToken";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET, POST } from "@/app/api/basket/[id]/route";

// No sign-in anywhere here: the link's token is the only credential. Instacart is a stubbed fetch.

const ID = "64b7f0c2a1b2c3d4e5f60718";
const TOKEN = "link-token";
const HASH = hashSecretToken(TOKEN);
const EXPIRES = "2027-01-05T09:00:00.000Z";
const INSTACART_LINK = "https://customers.dev.instacart.tools/store/shopping_lists/1";
const NOT_FOUND = { error: "This link is invalid, already used or expired." };

const items = [{ name: "flour", amount: 2, unit: "cup", checked: false }];
const list = { _id: ID, userId: "user@example.com", name: "Week of Jan 4", items, approval: { status: "pending", expiresAt: EXPIRES } };

const fetchMock = vi.fn();
const params = (id = ID) => ({ params: Promise.resolve({ id }) });

function view(query: string, id = ID) {
  return GET(new NextRequest(`http://localhost/api/basket/${id}${query}`), params(id));
}

function decide(body: unknown, id = ID, raw?: string) {
  const init = { method: "POST", headers: { "content-type": "application/json" }, body: raw ?? JSON.stringify(body) };
  return POST(new NextRequest(`http://localhost/api/basket/${id}`, init), params(id));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("INSTACART_API_KEY", "keys.test");
  vi.stubEnv("INSTACART_API_URL", "");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  data.lists.getPendingApproval.mockResolvedValue(list);
  data.lists.decideApproval.mockResolvedValue({ ...list, approval: { status: "approved", expiresAt: EXPIRES } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/basket/[id]: shows a pending basket and never changes it", () => {
  it("returns the basket, its expiry and the providers offered, looked up by the token's hash", async () => {
    const res = await view(`?t=${TOKEN}`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      name: "Week of Jan 4",
      items,
      expiresAt: EXPIRES,
      providers: [
        { id: "plain_list", name: "Shopping list" },
        { id: "instacart", name: "Instacart" },
      ],
    });
    expect(data.lists.getPendingApproval).toHaveBeenCalledWith(ID, HASH);
    expect(data.lists.decideApproval).not.toHaveBeenCalled();
  });

  it("tells HTTP caches not to store it, since the URL holds the token", async () => {
    expect((await view(`?t=${TOKEN}`)).headers.get("cache-control")).toBe("no-store");
  });

  it("offers only the plain list without an Instacart key", async () => {
    vi.stubEnv("INSTACART_API_KEY", "");
    const { providers } = await (await view(`?t=${TOKEN}`)).json();
    expect(providers).toEqual([{ id: "plain_list", name: "Shopping list" }]);
  });

  it.each([
    ["no token", "", ID],
    ["an empty token", "?t=", ID],
    ["a malformed id", `?t=${TOKEN}`, "not-an-id"],
  ])("404 for %s, without looking anything up", async (_case, query, id) => {
    const res = await view(query, id);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(NOT_FOUND);
    expectNoDataAccess();
  });

  it("404 when the token is wrong, used or expired (nothing pending matches)", async () => {
    data.lists.getPendingApproval.mockResolvedValueOnce(null);
    const res = await view("?t=someone-elses-guess");
    expect(res.status).toBe(404);
    expect(data.lists.getPendingApproval).toHaveBeenCalledWith(ID, hashSecretToken("someone-elses-guess"));
  });
});

describe("POST /api/basket/[id]: 400 for bad bodies, deciding nothing", () => {
  it.each(unparseableBodies)("400 for %s", async (_case, raw, error) => {
    const res = await decide(null, ID, raw);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it.each([
    ["no decision", { token: TOKEN, provider: "plain_list" }, "decision must be approve or reject."],
    ["an unknown decision", { token: TOKEN, decision: "maybe" }, "decision must be approve or reject."],
    ["a decision named like an object property", { token: TOKEN, decision: "constructor" }, "decision must be approve or reject."],
    ["approving without a provider", { token: TOKEN, decision: "approve" }, "provider must be one of the basket's providers."],
    ["approving with an unknown provider", { token: TOKEN, decision: "approve", provider: "walmart" }, "provider must be one of the basket's providers."],
  ])("400 for %s", async (_case, body, error) => {
    const res = await decide(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it("400 for approving with Instacart when it isn't offered (no key)", async () => {
    vi.stubEnv("INSTACART_API_KEY", "");
    const res = await decide({ token: TOKEN, decision: "approve", provider: "instacart" });
    expect(res.status).toBe(400);
    expectNoDataAccess();
  });
});

describe("POST /api/basket/[id]: 404 unless the token matches a pending basket", () => {
  it.each([
    ["no token", { decision: "reject" }, ID],
    ["a non-string token", { token: 123, decision: "reject" }, ID],
    ["a malformed id", { token: TOKEN, decision: "reject" }, "not-an-id"],
  ])("404 for %s, without looking anything up", async (_case, body, id) => {
    const res = await decide(body, id);
    expect(res.status).toBe(404);
    expectNoDataAccess();
  });

  it("404 for a wrong, reused or expired token, and Instacart is never called", async () => {
    data.lists.decideApproval.mockResolvedValueOnce(null);
    const res = await decide({ token: TOKEN, decision: "approve", provider: "instacart" });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(NOT_FOUND);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/basket/[id]: deciding", () => {
  it("rejecting records it and returns just the decision", async () => {
    const res = await decide({ token: TOKEN, decision: "reject", provider: "instacart" });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ decision: "rejected" });
    expect(data.lists.decideApproval).toHaveBeenCalledWith(ID, HASH, "rejected");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("approving with the plain list records it and returns the list result", async () => {
    const res = await decide({ token: TOKEN, decision: "approve", provider: "plain_list" });

    expect(await res.json()).toEqual({ decision: "approved", result: { kind: "list" } });
    expect(data.lists.decideApproval).toHaveBeenCalledWith(ID, HASH, "approved");
  });

  it("approving with Instacart sends the basket's name and items and returns the link", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ products_link_url: INSTACART_LINK })));

    const res = await decide({ token: TOKEN, decision: "approve", provider: "instacart" });

    expect(await res.json()).toEqual({ decision: "approved", result: { kind: "redirect", url: INSTACART_LINK } });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.title).toBe("Week of Jan 4");
    expect(sent.line_items.map((line: { name: string }) => line.name)).toEqual(["flour"]);
  });

  it("502 when Instacart fails, saying the basket is still approved", async () => {
    fetchMock.mockResolvedValueOnce(new Response("down", { status: 503 }));

    const res = await decide({ token: TOKEN, decision: "approve", provider: "instacart" });

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      decision: "approved",
      error: "Instacart is unavailable right now. Your basket is approved: use the shopping list.",
    });
  });
});
