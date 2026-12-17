import { beforeEach, describe, expect, it, vi } from "vitest";
import { setSession, signedOutSessions, signInAs } from "@/app/api/__tests__/routeTestUtils";

vi.mock("next-auth", async () => (await import("@/app/api/__tests__/routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("@/app/api/__tests__/routeTestUtils")).authModule);

import { getSessionUserId } from "@/lib/session";

describe("getSessionUserId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the signed-in user's email as their id", async () => {
    signInAs("user@example.com");

    expect(await getSessionUserId()).toBe("user@example.com");
  });

  it.each([...signedOutSessions, ["empty email", { user: { email: "" } }] as const])(
    "returns null for %s",
    async (_name, session) => {
      setSession(session);

      expect(await getSessionUserId()).toBeNull();
    },
  );
});
