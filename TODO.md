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

### T9 · Coverage reporting + floor  `[ ]`
- Vitest coverage (v8) and `pytest-cov` in CI; print a summary in the job log.
- Set the floor at the current numbers so coverage can't go down.
- **Done when:** CI fails if coverage drops below the floor.
- Depends on: T8

---

## Phase 2 — Hardening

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

## Phase 3 — Features
_James to add._

---

## Needs James
_The nightly run lists questions here in its PR description, not in this file.
James moves answers into the relevant item._
