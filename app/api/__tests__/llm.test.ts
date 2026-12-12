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

const llm = vi.hoisted(() => ({ chatStream: vi.fn(), getRecommendations: vi.fn() }));

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);
vi.mock("@/lib/llm", () => ({ chatStream: llm.chatStream }));
vi.mock("@/lib/ml", () => ({ getRecommendations: llm.getRecommendations }));

import * as llmRoute from "@/app/api/llm/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

function expectNoLlmCalls() {
  expect(llm.chatStream).not.toHaveBeenCalled();
  expect(llm.getRecommendations).not.toHaveBeenCalled();
}

// ─── /api/llm ─────────────────────────────────────────────────────────────────

describe("llm: no session → 401", () => {
  for (const [label, session] of signedOutSessions) {
    it(`POST with ${label}`, async () => {
      setSession(session);
      const res = await llmRoute.POST(jsonRequest("/api/llm", "POST", { message: "plan my week" }));
      expect(res.status).toBe(401);
      expectNoDataAccess();
      expectNoLlmCalls();
    });

    it(`GET with ${label}`, async () => {
      setSession(session);
      const res = await llmRoute.GET(getRequest("/api/llm"));
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });
  }
});

describe("llm: POST invalid body → 400", () => {
  const bodies: [string, string][] = [
    ["malformed JSON", "{not json"],
    ["JSON null", "null"],
    ["missing message", "{}"],
    ["empty message", JSON.stringify({ message: "" })],
    ["blank message", JSON.stringify({ message: "   " })],
    ["numeric message", JSON.stringify({ message: 5 })],
    ["array message", JSON.stringify({ message: ["hi"] })],
  ];
  for (const [label, text] of bodies) {
    it(label, async () => {
      const res = await llmRoute.POST(rawRequest("/api/llm", "POST", text));
      expect(res.status).toBe(400);
      expectNoDataAccess();
      expectNoLlmCalls();
    });
  }
});

describe("llm: GET reads the signed-in user's history", () => {
  it("passes the session user id and limit", async () => {
    const res = await llmRoute.GET(getRequest("/api/llm?limit=20"));
    expect(res.status).toBe(200);
    expect(data.chat.getHistory).toHaveBeenCalledWith("user@example.com", 20);
  });
});
