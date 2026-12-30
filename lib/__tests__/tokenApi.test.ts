import { afterEach, describe, expect, it, vi } from "vitest";
import { createToken, listTokens, revokeToken } from "@/lib/activity/tokenApi";

const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const stubFetch = (result: Response | Error) => {
  const fetch = result instanceof Error ? vi.fn().mockRejectedValue(result) : vi.fn().mockResolvedValue(result);
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => vi.unstubAllGlobals());

const listed = [{ _id: "t1", name: "iPhone", createdAt: "2026-12-30T06:00:00.000Z" }];

describe("listTokens", () => {
  it.each([
    ["a 200", reply(200, listed), listed],
    ["a 401", reply(401, { error: "Unauthorized" }), null],
    ["a network error", new Error("offline"), null],
  ])("after %s gives %j", async (_label, result, expected) => {
    const fetch = stubFetch(result);
    await expect(listTokens()).resolves.toEqual(expected);
    expect(fetch).toHaveBeenCalledWith("/api/activity/tokens");
  });
});

describe("createToken", () => {
  it.each([
    ["a 201", reply(201, { _id: "t1", name: "iPhone", token: "secret-token" }), "secret-token"],
    ["a 400", reply(400, { error: "name is required" }), null],
    ["a network error", new Error("offline"), null],
  ])("after %s gives %j", async (_label, result, expected) => {
    const fetch = stubFetch(result);
    await expect(createToken("iPhone")).resolves.toBe(expected);
    expect(fetch).toHaveBeenCalledWith("/api/activity/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "iPhone" }),
    });
  });
});

describe("revokeToken", () => {
  it.each([
    ["a 200", reply(200, { deleted: true }), true],
    ["a 404", reply(404, { error: "Not found" }), false],
    ["a network error", new Error("offline"), false],
  ])("after %s gives %s", async (_label, result, expected) => {
    const fetch = stubFetch(result);
    await expect(revokeToken("t1")).resolves.toBe(expected);
    expect(fetch).toHaveBeenCalledWith("/api/activity/tokens/t1", { method: "DELETE" });
  });
});
