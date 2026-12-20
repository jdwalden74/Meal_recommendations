import { defaultCache } from "@serwist/turbopack/worker";
import { ExpirationPlugin, NetworkOnly, StaleWhileRevalidate, type RuntimeCaching } from "serwist";

const RECIPE_API_PATH = /^\/api\/cookbook(\/[^/]+)?$/; // the recipe list and one recipe
const RECIPE_PHOTO_HOST = /\.public\.blob\.vercel-storage\.com$/;
const MAX_CACHED_RECIPE_RESPONSES = 200;
const RECIPE_CACHE_SECONDS = 30 * 24 * 60 * 60;

/** A recipe photo, either straight from Vercel Blob or resized by next/image (/_next/image?url=…). */
function isRecipePhoto(url: URL): boolean {
  const photoUrl = url.pathname === "/_next/image" ? url.searchParams.get("url") : url.href;
  if (!photoUrl) return false;
  try {
    return RECIPE_PHOTO_HOST.test(new URL(photoUrl).hostname);
  } catch {
    return false; // a relative next/image url, i.e. not a Blob photo
  }
}

function recipeCache(cacheName: string) {
  return new StaleWhileRevalidate({
    cacheName,
    plugins: [new ExpirationPlugin({ maxEntries: MAX_CACHED_RECIPE_RESPONSES, maxAgeSeconds: RECIPE_CACHE_SECONDS })],
  });
}

/**
 * Runtime caching rules for the service worker (app/sw.ts). Sign-in and session
 * responses must never come from a cache, so /api/auth/* always goes to the network.
 * defaultCache has a similar rule, but listing ours first doesn't depend on its order.
 * Recipes and their photos are served from the cache (refreshed in the background) so
 * the cookbook still opens offline.
 */
export const runtimeCaching: RuntimeCaching[] = [
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/api/auth/"),
    handler: new NetworkOnly(),
  },
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && RECIPE_API_PATH.test(url.pathname),
    method: "GET",
    handler: recipeCache("recipes-api"),
  },
  {
    matcher: ({ url }) => isRecipePhoto(url),
    handler: recipeCache("recipe-photos"),
  },
  ...defaultCache,
];
