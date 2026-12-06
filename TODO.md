# Nightly TODO

This file is the work queue for the nightly scheduled task. James owns it: the nightly
run **reads** it but never edits it. Progress (claimed / done / blocked / attempts) is
tracked by the run on the `nightly-state` branch, not here.

**How the run picks work:** first item, top to bottom, whose status is `[ ]` and whose
`Depends on` items are all merged into `main`. One item per run. Items marked
`[needs-james]` are never picked.

**Status keys:** `[ ]` ready · `[x]` merged (James ticks this) · `[needs-james]` needs a
decision first · `[skip]` parked

**Every item must:** ship with tests, pass `tsc --noEmit` + `npm run lint` + all test
suites, stay under ~400 changed lines, add no runtime dependencies (dev deps OK if
listed in the PR), and not touch auth config, `.env*`, `aws/`, or Docker files.

---

## Phase 1 — Test harness & CI

### T1 · Set up Vitest  `[ ]`
- Add Vitest (dev dep) with a config that resolves the `@/` path alias from `tsconfig.json`.
- Add `"test": "vitest run"` and `"typecheck": "tsc --noEmit"` to `package.json`.
- One smoke test (e.g. `cn()` in `lib/utils.ts`) to prove the setup works.
- **Done when:** `npm test` and `npm run typecheck` both pass locally in a clean clone.
- Depends on: —

### T2 · Extract + test meal-plan validators  `[ ]`
- Move `isValidIsoDate`, `validateNutrition`, `validateMeal`, `validateDayMeals` out of
  `app/api/meal-plan/route.ts` into `lib/validation.ts` (exported). **No behavior change.**
- Unit tests: valid inputs, each missing/wrong-typed field, bad dates, negative/NaN macros.
- **Done when:** route imports from `lib/validation.ts`; tests cover every branch.
- Depends on: T1

### T3 · Extract + test LLM action parsing  `[ ]`
- Move `isValidLlmAction` and `parseAndValidateMealActions` out of `app/api/llm/route.ts`
  into `lib/llmActions.ts`. **No behavior change.**
- Unit tests: well-formed `set_meal` / `clear_meal` blocks, malformed JSON, unknown action
  types, multiple blocks in one reply, blocks with injected extra fields, empty reply.
- **Done when:** route imports the new module; tests cover every branch.
- Depends on: T1

### T4 · Data layer tests with mocked MongoDB  `[ ]`
- Mock the collection returned by `getDb()` (no real database, no network).
- Cover: `UserPreferencesData.upsertPreferences`, `MealRatingData.addRating` upsert by
  `(userId, mealId)`, `MealPlanData.upsertDay`, and that `RecipeData` / `ShoppingListData`
  reads/updates/deletes are always filtered by `userId` (one user can't touch another's data).
- **Done when:** each listed method has tests asserting the exact query/filter sent to Mongo.
- Depends on: T1

### T5 · API route auth + validation tests  `[ ]`
- Mock `getServerSession` and the data layer.
- For every route under `app/api/` (except `auth/`): no session → 401.
- For POST/PUT/PATCH routes: invalid bodies → 400 and the data layer is never called.
- **Done when:** a test file per route group; all pass. May be split across two runs
  (T5a: meal-plan, ratings, preferences, chat, llm · T5b: cookbook, shopping-list,
  recommendations, login).
- Depends on: T2, T3, T4

### T6 · `lib/ml.ts` client tests  `[ ]`
- Mock the HTTP call to the ML service.
- Cover: success mapping, ML service down / timeout / non-200 → behavior is defined and
  doesn't crash the route.
- **Done when:** tests pass; if current error handling is missing, add it and note it in the PR.
- Depends on: T1

### T7 · pytest for the ML service  `[ ]`
- Add `ml/tests/` and a `requirements-dev.txt` (pytest, httpx).
- Build a tiny in-test fixture model (a handful of fake foods) — **no USDA data, no pickles
  from disk.**
- Cover: `build_query_vector`, `build_exclusion_mask` (allergens/restrictions actually
  excluded), `GET /health`, `POST /recommend` happy path + invalid request → 422.
- **Done when:** `pytest ml/tests` passes in a clean environment.
- Depends on: —

### T8 · GitHub Actions CI  `[ ]`
- `.github/workflows/ci.yml` on `pull_request` and push to `main`:
  `npm ci` → typecheck → lint → `npm test` · and a Python job → `pytest ml/tests`.
- No secrets used; nothing deployed.
- **Done when:** the PR for this item shows CI green on itself.
- Depends on: T1, T7

### T9 · Coverage reporting + ratchet  `[ ]`
- Vitest coverage (v8) and `pytest-cov` in CI; print a summary in the job log.
- **Measured scope:** `lib/`, `app/api/`, `ml/`. Excluded: `components/`, `app/**/page.tsx`,
  `scripts/`, config files.
- Set the minimum at the current coverage (rounded down). CI fails if a PR lowers it.
- **Done when:** CI fails on a deliberate coverage drop (show this in the PR) and passes otherwise.
- Depends on: T8

### T10 · Fill coverage gaps to 80%  `[ ]`
- Use the T9 report to find the least-covered files in `lib/`, `app/api/`, `ml/` and add tests,
  worst first. Each run raises the ratchet to the new number.
- Test behavior, not lines: no tests that only exist to execute code without asserting anything.
- Repeatable: one run = one batch of files (stay under ~400 lines). Track batches as
  T10a, T10b, … in state.
- **Done when:** measured scope is ≥ 80% and the minimum is locked at 80% in CI config.
- Depends on: T9

---

## Phase 2 — Simplification

Goal: less code and less complexity with **no behavior change**. Rules on top of the usual ones:
- Only refactor code that is covered by tests. If coverage is missing, add tests first in the same PR.
- Coverage must not drop. All existing tests pass unchanged.
- Every PR reports the line-count delta (`git diff --shortstat main`) and what got simpler.
- UI files (`components/`, pages) have little test coverage: list exactly what James should click
  through by hand in "Please verify by hand".

### S1 · Remove unused dependencies and dead files  `[ ]`
- Candidates found 2026-12-06 (re-verify with grep before removing): `react-router`, `axios`,
  `uuid` + `@types/uuid`, `@huggingface/inference` (no imports in app/lib/components/scripts),
  and `components/calendar/mockData.ts` (not imported anywhere).
- Also run `npx knip` (don't add it as a dependency) and remove anything else it reports that is
  clearly unused. List anything uncertain in the PR instead of removing it.
- **Done when:** removed items are gone, `npm ci` + build checks pass, PR lists what was removed.
- Depends on: T10

### S2 · Shared auth helper for API routes  `[ ]`
- 11 route files each define their own `getAuthenticatedUserId()` / `getServerSession` boilerplate.
  Replace with one helper in `lib/session.ts` (e.g. `requireUserId()` returning the id or a 401
  `Response`). Don't change `lib/auth.ts`.
- **Done when:** every route uses the helper; the T5 auth tests pass unchanged.
- Depends on: S1

### S3 · DataLayer boilerplate  `[ ]`
- Every class in `lib/datalayer.ts` repeats a private `getCollection()`. Move to one generic
  method on the base class (collection name passed in). Keep public method signatures identical.
- **Done when:** T4 tests pass unchanged; file is shorter.
- Depends on: S1

### S4 · Split the LLM route  `[ ]`
- `app/api/llm/route.ts` (~500 lines) mixes prompt building, plan summarizing, streaming and
  persistence. Move `buildSystemPrompt` / `summarizePlans` to `lib/llmPrompt.ts` with snapshot
  tests on representative inputs, so the prompt text is provably unchanged.
- **Done when:** route is mostly request handling; snapshot tests pass.
- Depends on: S2

### S5 · Simplification audit of the large UI files  `[ ]`
- Report only, no code changes: write `docs/simplification-audit.md` covering `ChatBox.tsx`,
  `app/dashboard/page.tsx`, `app/calendar/page.tsx`, `app/profile/page.tsx`, `app/onboarding/page.tsx`
  and `ml/main.py`. For each: duplicated logic, state that could be derived, pieces that could be
  their own component/hook, estimated lines saved, and risk.
- End with a ranked list of proposed refactor items. James turns the ones he wants into S6+.
- **Done when:** the doc is in the PR.
- Depends on: S1

---

## Phase 3 — Hardening

### H1 · Remove `app/api/test/route.ts`  `[x]`
- Removed by James's decision (2026-12-06). It was an unauthenticated GET that returned
  every document in the `users` collection.

### H2 · Cookbook + shopping-list input validation  `[ ]`
- Same pattern as T2: extract validators for recipe / shopping-list bodies into
  `lib/validation.ts`, add tests, and add any missing checks (string length caps,
  servings > 0, ingredient array limits).
- Depends on: T5

### H3 · Upload route limits  `[ ]`
- `app/api/cookbook/upload`: enforce file type (images only) and a max size; tests for
  rejected types/sizes (mock `@vercel/blob`).
- Depends on: T5

---

## Phase 4 — Features

### F1 · Replace `next-pwa` with Serwist (Turbopack)  `[ ]`
- **Decided (James, 2026-12-06): use Serwist.** `next-pwa` is a webpack plugin and Turbopack
  (default in Next 16) doesn't run webpack plugins, so no service worker is generated today.
- Follow the official Turbopack guide: https://serwist.pages.dev/docs/next/turbo
  (`@serwist/turbopack`, `serwist`, `esbuild-wasm`; Serwist's route handler; `app/sw.ts`).
- **Approved dependency exception:** add those packages as the guide says; remove `next-pwa` and
  any `next-pwa` config from `next.config.ts`. Keep `turbopack: {}` and the image remotePatterns.
- Service worker: precache the app shell + `defaultCache`; never cache `/api/auth/*`. (Recipe/API
  caching rules are F4, not this item.)
- Tests: unit test that `next.config.ts` no longer references `next-pwa`, and that the SW config
  excludes `/api/auth`. Build check: `npm run build` succeeds and the PR pastes the build output
  showing the SW route/file is produced.
- **Verify by hand:** `npm run build && npm start` → DevTools → Application → Service Workers shows
  it active; app is installable.
- Depends on: T8

### F2 · Real PWA icons  `[ ]`
- `public/manifest.json` uses `/next.svg` (the Next.js logo). Generate PNG icons 192×192 and
  512×512 (plus a maskable 512) and an `apple-touch-icon.png` from `app/icon.svg`; update the
  manifest and `app/layout.tsx` metadata.
- Test: a unit test that parses `manifest.json` and asserts every icon file exists in `public/`.
- Depends on: T1

### F3 · "Mark as cooked" sets `lastCooked`  `[ ]`
- Nothing in the UI sets `lastCooked` even though `RecipeCard` shows it and `PUT /api/cookbook/[id]`
  accepts it. Add a "Mark as cooked" action at the end of `CookMode` (and/or in the recipe header)
  that PUTs `lastCooked: now`.
- Tests: API route test that `lastCooked` is accepted, persisted, and rejected if not a valid date.
- **Verify by hand:** finish cook mode → card shows today as last cooked.
- Depends on: T5

### F4 · Offline caching for recipes  `[ ]`
- Cache-first (stale-while-revalidate) for `GET /api/cookbook` and `GET /api/cookbook/[id]`, and
  recipe photos from `*.public.blob.vercel-storage.com`. Never cache `/api/auth/*`.
- **Verify by hand:** visit recipes, go offline in DevTools, reload → still loads.
- Depends on: F1

### Ideas (James to scope before they run)

### F5 · Add a cookbook recipe to the meal-plan calendar  `[needs-james]`
- From a recipe, pick a day + meal slot → becomes that slot's `Meal` with the recipe's per-serving
  macros. Open question: link by `recipeId` (stays in sync) or copy (snapshot)?

### F6 · Save a chat-suggested meal into the cookbook  `[needs-james]`
- A "Save to cookbook" action on meals the Gemini chat proposes. Open question: does Gemini output
  enough detail (ingredients with amounts, steps), or does this need a follow-up LLM call?

### F7 · Weekly shopping list from the meal plan  `[needs-james]`
- One list for the whole week, merging ingredients across recipes (combine same name + unit).
  Open question: only meals linked to cookbook recipes (needs F5), or also LLM-generated meals?

---

## Needs James
_The nightly run lists questions here in its PR description, not in this file.
James moves answers into the relevant item._
