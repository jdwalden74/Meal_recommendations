import { describe, expect, it } from "vitest";
import { NetworkOnly } from "serwist";
import { runtimeCaching } from "@/lib/serviceWorkerCaching";

const APP_ORIGIN = "https://app.example.com";

function matchesAuthRule(href: string): boolean {
  const { matcher } = runtimeCaching[0];
  const url = new URL(href);
  if (typeof matcher !== "function") throw new Error("expected the auth rule to use a function matcher");
  return Boolean(
    matcher({ url, sameOrigin: url.origin === APP_ORIGIN, request: new Request(url), event: {} as ExtendableEvent })
  );
}

describe("service worker runtime caching", () => {
  it("sends /api/auth requests to the network only, before any caching rule", () => {
    expect(runtimeCaching[0].handler).toBeInstanceOf(NetworkOnly);
  });

  it.each(["/api/auth/session", "/api/auth/callback/google", "/api/auth/csrf"])("applies the network-only rule to %s", (path) => {
    expect(matchesAuthRule(APP_ORIGIN + path)).toBe(true);
  });

  it.each([
    ["another API route", `${APP_ORIGIN}/api/meal-plan`],
    ["a page", `${APP_ORIGIN}/dashboard`],
    ["another site's /api/auth", "https://other.example.com/api/auth/session"],
  ])("leaves %s to the default rules", (_label, href) => {
    expect(matchesAuthRule(href)).toBe(false);
  });
});
