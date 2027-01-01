import { afterEach, describe, expect, it, vi } from "vitest";
import { decideBasket, loadBasket } from "@/lib/grocery/basketApi";

const ID = "64b7f0c2a1b2c3d4e5f60718";
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const stubFetch = (result: Response | Error) => {
  const fetch = result instanceof Error ? vi.fn().mockRejectedValue(result) : vi.fn().mockResolvedValue(result);
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => vi.unstubAllGlobals());

const basket = { name: "Week of Jan 4", items: [], expiresAt: "2027-01-05T09:00:00.000Z", providers: [] };

describe("loadBasket", () => {
  const unreachable = { error: "Couldn't reach the app. Check your connection and try again." };

  it.each([
    ["a 200", reply(200, basket), basket],
    ["a 404", reply(404, { error: "This link is invalid, already used or expired." }), { error: "This link is invalid, already used or expired." }],
    ["a 500 without an error message", reply(500, {}), unreachable],
    ["a 500 that isn't JSON", new Response("Internal Server Error", { status: 500 }), unreachable],
    ["a network error", new Error("offline"), unreachable],
  ])("after %s gives %j", async (_label, result, expected) => {
    stubFetch(result);
    await expect(loadBasket(ID, "tok")).resolves.toEqual(expected);
  });

  it("sends the token URL-encoded in the query", async () => {
    const fetch = stubFetch(reply(200, basket));
    await loadBasket(ID, "a+b/c");
    expect(fetch).toHaveBeenCalledWith(`/api/basket/${ID}?t=a%2Bb%2Fc`);
  });
});

describe("decideBasket", () => {
  it("posts the token, decision and provider and gives back the server's reply", async () => {
    const decided = { decision: "approved", result: { kind: "list" } };
    const fetch = stubFetch(reply(200, decided));

    await expect(decideBasket(ID, "tok", "approve", "plain_list")).resolves.toEqual(decided);
    expect(fetch).toHaveBeenCalledWith(`/api/basket/${ID}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "tok", decision: "approve", provider: "plain_list" }),
    });
  });

  it("passes an error reply through", async () => {
    stubFetch(reply(404, { error: "This link is invalid, already used or expired." }));
    await expect(decideBasket(ID, "tok", "reject")).resolves.toEqual({ error: "This link is invalid, already used or expired." });
  });

  it("gives an offline error when the app can't be reached", async () => {
    stubFetch(new Error("offline"));
    await expect(decideBasket(ID, "tok", "reject")).resolves.toEqual({
      error: "Couldn't reach the app. Check your connection and try again.",
    });
  });
});
