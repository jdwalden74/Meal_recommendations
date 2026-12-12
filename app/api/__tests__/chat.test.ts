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
} from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import * as chatRoute from "@/app/api/chat/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

// ─── /api/chat ────────────────────────────────────────────────────────────────

describe("chat: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET", () => chatRoute.GET(getRequest("/api/chat"))],
    ["POST", () => chatRoute.POST(jsonRequest("/api/chat", "POST", { role: "user", content: "hi" }))],
    ["DELETE", () => chatRoute.DELETE()],
  ];
  for (const [method, call] of calls) {
    for (const [label, session] of signedOutSessions) {
      it(`${method} with ${label}`, async () => {
        setSession(session);
        const res = await call();
        expect(res.status).toBe(401);
        expectNoDataAccess();
      });
    }
  }
});

describe("chat: GET limit validation", () => {
  for (const limit of ["0", "-3", "201", "abc"]) {
    it(`limit=${limit} → 400`, async () => {
      const res = await chatRoute.GET(getRequest(`/api/chat?limit=${limit}`));
      expect(res.status).toBe(400);
      expectNoDataAccess();
    });
  }

  it("defaults to 50 for the signed-in user", async () => {
    const res = await chatRoute.GET(getRequest("/api/chat"));
    expect(res.status).toBe(200);
    expect(data.chat.getHistory).toHaveBeenCalledWith("user@example.com", 50);
  });
});

describe("chat: POST invalid body → 400", () => {
  const bodies: [string, unknown][] = [
    ["null body", null],
    ["missing role", { content: "hi" }],
    ["role system", { role: "system", content: "hi" }],
    ["missing content", { role: "user" }],
    ["blank content", { role: "user", content: "   " }],
    ["numeric content", { role: "user", content: 42 }],
    ["structuredOutput array", { role: "user", content: "hi", structuredOutput: [] }],
    ["structuredOutput string", { role: "user", content: "hi", structuredOutput: "x" }],
  ];
  for (const [label, body] of bodies) {
    it(label, async () => {
      const res = await chatRoute.POST(jsonRequest("/api/chat", "POST", body));
      expect(res.status).toBe(400);
      expectNoDataAccess();
    });
  }

  it("malformed JSON", async () => {
    const res = await chatRoute.POST(rawRequest("/api/chat", "POST", "{x"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON." });
    expectNoDataAccess();
  });

  it("a valid message is saved for the signed-in user", async () => {
    const res = await chatRoute.POST(
      jsonRequest("/api/chat", "POST", { role: "assistant", content: " hello ", userId: "other@example.com" })
    );
    expect(res.status).toBe(201);
    expect(data.chat.addMessage).toHaveBeenCalledWith({
      userId: "user@example.com",
      role: "assistant",
      content: "hello",
    });
  });
});

describe("chat: DELETE clears only the signed-in user's history", () => {
  it("passes the session user id", async () => {
    const res = await chatRoute.DELETE();
    expect(res.status).toBe(200);
    expect(data.chat.clearHistory).toHaveBeenCalledWith("user@example.com");
  });
});
