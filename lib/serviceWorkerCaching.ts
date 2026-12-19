import { defaultCache } from "@serwist/turbopack/worker";
import { NetworkOnly, type RuntimeCaching } from "serwist";

/**
 * Runtime caching rules for the service worker (app/sw.ts). Sign-in and session
 * responses must never come from a cache, so /api/auth/* always goes to the network.
 * defaultCache has a similar rule, but listing ours first doesn't depend on its order.
 */
export const runtimeCaching: RuntimeCaching[] = [
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/api/auth/"),
    handler: new NetworkOnly(),
  },
  ...defaultCache,
];
