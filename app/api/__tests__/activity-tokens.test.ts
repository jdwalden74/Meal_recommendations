import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  data,
  expectNoDataAccess,
  getRequest,
  jsonRequest,
  rawRequest,
  setSession,
  signInAs,
  signedOutSessions,
  unparseableBodies,
} from "./routeTestUtils";
import { hashIngestToken } from "@/lib/activity/ingestToken";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET as listTokens, POST as createToken } from "@/app/api/activity/tokens/route";
import { DELETE as revokeToken } from "@/app/api/activity/tokens/[id]/route";

const USER = "user@example.com";
const ID = "64b7f0c2a1b2c3d4e5f60718";
const URL = "/api/activity/tokens";

const asNext = (request: Request) => new NextRequest(request);
const post = (body: unknown) => createToken(asNext(jsonRequest(URL, "POST", body)));
const revoke = (id = ID) => revokeToken(asNext(getRequest(`${URL}/${id}`)), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  signInAs(USER);
});

describe("activity tokens: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET list", () => listTokens()],
    ["POST", () => post({ name: "iPhone" })],
    ["DELETE", () => revoke()],
  ];

  for (const [sessionLabel, session] of signedOutSessions) {
    it.each(calls)(`%s with ${sessionLabel}`, async (_label, call) => {
      setSession(session);
      expect((await call()).status).toBe(401);
      expectNoDataAccess();
    });
  }
});

describe("GET /api/activity/tokens", () => {
  it("lists the signed-in user's tokens", async () => {
    const tokens = [{ _id: ID, name: "iPhone", createdAt: "2026-12-30T06:00:00.000Z" }];
    data.ingestTokens.getTokens.mockResolvedValueOnce(tokens);
    const res = await listTokens();
    expect(await res.json()).toEqual(tokens);
    expect(data.ingestTokens.getTokens).toHaveBeenCalledWith(USER);
  });
});

describe("POST /api/activity/tokens", () => {
  it.each([
    ["missing name", {}, "name is required"],
    ["blank name", { name: "  " }, "name is required"],
    ["name not text", { name: 5 }, "name is required"],
    ["name too long", { name: "x".repeat(201) }, "name must be at most 200 characters"],
  ])("400 for %s, without storing anything", async (_label, body, error) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it.each(unparseableBodies)("400 for %s", async (_label, raw, error) => {
    const res = await createToken(asNext(rawRequest(URL, "POST", raw)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expectNoDataAccess();
  });

  it("returns the new token once and stores only its hash, for the signed-in user", async () => {
    const res = await post({ name: " iPhone Shortcut ", userId: "someone@else.com" });
    expect(res.status).toBe(201);
    const { _id, name, token } = await res.json();
    expect({ _id, name }).toEqual({ _id: "token-1", name: "iPhone Shortcut" });
    expect(data.ingestTokens.createToken).toHaveBeenCalledWith(USER, "iPhone Shortcut", hashIngestToken(token));
    expect(JSON.stringify(data.ingestTokens.createToken.mock.calls)).not.toContain(token);
  });
});

describe("DELETE /api/activity/tokens/[id]", () => {
  it("revokes the signed-in user's token", async () => {
    data.ingestTokens.revokeToken.mockResolvedValueOnce({ deletedCount: 1 });
    const res = await revoke();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });
    expect(data.ingestTokens.revokeToken).toHaveBeenCalledWith(USER, ID);
  });

  it("404 when the token isn't the user's (or is already revoked)", async () => {
    expect((await revoke()).status).toBe(404);
  });

  it("404 for a malformed id, without querying", async () => {
    expect((await revoke("abc")).status).toBe(404);
    expectNoDataAccess();
  });
});
