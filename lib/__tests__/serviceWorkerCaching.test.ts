import { describe, expect, it } from "vitest";
import { NetworkOnly, StaleWhileRevalidate } from "serwist";
import { runtimeCaching } from "@/lib/serviceWorkerCaching";

const APP_ORIGIN = "https://app.example.com";
const BLOB_PHOTO = "https://abc123.public.blob.vercel-storage.com/recipes/user/photo.jpg";
const [authRule, recipeApiRule, recipePhotoRule] = runtimeCaching;

function matches(rule: (typeof runtimeCaching)[number], href: string): boolean {
  const { matcher } = rule;
  const url = new URL(href);
  if (typeof matcher !== "function") throw new Error("expected the rule to use a function matcher");
  return Boolean(
    matcher({ url, sameOrigin: url.origin === APP_ORIGIN, request: new Request(url), event: {} as ExtendableEvent })
  );
}

const nextImage = (src: string) => `${APP_ORIGIN}/_next/image?url=${encodeURIComponent(src)}&w=640&q=75`;

describe("service worker runtime caching", () => {
  it("sends /api/auth requests to the network only, before any caching rule", () => {
    expect(authRule.handler).toBeInstanceOf(NetworkOnly);
  });

  it.each([
    "/api/auth/session",
    "/api/auth/callback/google",
    "/api/auth/csrf",
    "/api/basket/64b7f0c2a1b2c3d4e5f60718?t=token",
    "/basket/64b7f0c2a1b2c3d4e5f60718/review?t=token",
  ])("applies the network-only rule to %s", (path) => {
    expect(matches(authRule, APP_ORIGIN + path)).toBe(true);
  });

  it.each([
    ["another API route", `${APP_ORIGIN}/api/meal-plan`],
    ["a page", `${APP_ORIGIN}/dashboard`],
    ["another site's /api/auth", "https://other.example.com/api/auth/session"],
  ])("leaves %s to the default rules", (_label, href) => {
    expect(matches(authRule, href)).toBe(false);
  });
});

describe("recipe caching (stale-while-revalidate)", () => {
  it("serves recipe GETs and recipe photos from the cache while refreshing them", () => {
    expect(recipeApiRule.method).toBe("GET");
    expect(recipeApiRule.handler).toBeInstanceOf(StaleWhileRevalidate);
    expect(recipePhotoRule.handler).toBeInstanceOf(StaleWhileRevalidate);
  });

  it.each([
    ["the recipe list", `${APP_ORIGIN}/api/cookbook`, true],
    ["a filtered recipe list", `${APP_ORIGIN}/api/cookbook?favorite=true`, true],
    ["one recipe", `${APP_ORIGIN}/api/cookbook/r1`, true],
    ["a deeper cookbook path", `${APP_ORIGIN}/api/cookbook/r1/extra`, false],
    ["sign-in", `${APP_ORIGIN}/api/auth/session`, false],
    ["another API route", `${APP_ORIGIN}/api/meal-plan`, false],
    ["another site's /api/cookbook", "https://other.example.com/api/cookbook", false],
  ])("recipe API rule: %s → %s", (_label, href, expected) => {
    expect(matches(recipeApiRule, href)).toBe(expected);
  });

  it.each([
    ["a Blob photo", BLOB_PHOTO, true],
    ["a Blob photo through next/image", nextImage(BLOB_PHOTO), true],
    ["a Google avatar through next/image", nextImage("https://lh3.googleusercontent.com/a/photo"), false],
    ["a local image through next/image", nextImage("/icons/icon-192.png"), false],
    ["next/image without a url", `${APP_ORIGIN}/_next/image`, false],
    ["a look-alike host", "https://public.blob.vercel-storage.com.evil.example/photo.jpg", false],
    ["an app page", `${APP_ORIGIN}/cookbook`, false],
  ])("recipe photo rule: %s → %s", (_label, href, expected) => {
    expect(matches(recipePhotoRule, href)).toBe(expected);
  });
});
