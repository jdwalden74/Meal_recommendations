import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { setSession, signedOutSessions, signInAs } from "@/app/api/__tests__/routeTestUtils";

vi.mock("next-auth", async () => (await import("@/app/api/__tests__/routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("@/app/api/__tests__/routeTestUtils")).authModule);

import { requireUserId } from "@/lib/session";

describe("requireUserId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the signed-in user's email as their id", async () => {
    signInAs("user@example.com");

    expect(await requireUserId()).toBe("user@example.com");
  });

  it.each([...signedOutSessions, ["empty email", { user: { email: "" } }] as const])(
    "returns a 401 response for %s",
    async (_name, session) => {
      setSession(session);

      const result = await requireUserId();

      expect(result).toBeInstanceOf(NextResponse);
      const response = result as NextResponse;
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Unauthorized." });
    },
  );
});
