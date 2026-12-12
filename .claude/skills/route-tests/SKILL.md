---
name: route-tests
description: How to write tests for a Next.js API route in app/api/ in this repo, with next-auth, the data layer and LLM/ML clients mocked. Use when adding or changing any route under app/api/, or when asked for route tests.
---

# API route tests

Tests live in `app/api/__tests__/<route-group>.test.ts`, one file per route group (`meal-plan`,
`chat`, `llm`, `ratings`, `preferences`, …). `__tests__` starts with `_`, so Next.js never treats it
as a route. Shared mocks are in `app/api/__tests__/routeTestUtils.ts`; read it first and extend it
rather than re-mocking in each file.

## Every route needs all three

1. **401 without sign-in, for every method.** Loop over `signedOutSessions` (no session, a session
   without a user, a user without an email). Assert the status **and** `expectNoDataAccess()`.
2. **400 for invalid input, for every POST/PUT/PATCH** (and invalid query params on GET).
   One case per validation rule: missing field, wrong type, out of range, blank string, plus
   **malformed JSON** (`rawRequest(url, method, "{x")`) and a JSON `null` body. Assert the status,
   the error message where the route gives one, and `expectNoDataAccess()`.
3. **User isolation, for every route:** at least one valid request asserting the data layer was
   called with the **signed-in user's id** (`toHaveBeenCalledWith("user@example.com", …)`), and for
   writes, that a `userId` (or other unknown fields) in the body is **ignored**. This is required,
   not optional (James, 2026-12-12).

## Setup pattern

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { data, expectNoDataAccess, getRequest, jsonRequest, rawRequest,
  setSession, signInAs, signedOutSessions } from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET, POST } from "@/app/api/<route>/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});
```

- **New data-layer class?** Add a group of `vi.fn()`s to `data` and a constructor function to
  `datalayerModule` that returns it. Use a plain `function X() { return data.x; }`, not an arrow
  function: the route calls `new X()`.
- **Route calls the LLM or ML service?** Mock `@/lib/llm` / `@/lib/ml` with `vi.hoisted` fns and
  assert they're **not** called on 401/400.
- **Other outside services** (`@vercel/blob`, email, grocery APIs): always mocked. Never let a
  test reach the network or a real database.

## When the route itself is wrong

If a test shows the route returns 500 where it should return 400 (e.g. `await request.json()`
throws on malformed JSON), fix the route with the smallest change, matching the existing style:

```ts
let body;
try {
  body = await request.json();
} catch {
  return Response.json({ error: "Invalid JSON." }, { status: 400 });
}
```

List every such behavior change in the PR body. Don't touch `app/api/auth/` or `lib/auth.ts`.

## Before finishing

Run the `check` skill. Keep the PR under ~400 changed lines; split route groups into parts if needed.
