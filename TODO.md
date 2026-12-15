# Nightly TODO

This file is the work queue for the nightly scheduled task. James owns it: the nightly
run **reads** it but never edits it. Progress (claimed / done / blocked / attempts) is
tracked by the run on the `nightly-state` branch, not here.

**How the run picks work:** first item, top to bottom, whose status is `[ ]` and whose
`Depends on` items are all merged into `main`. **Up to two items per run**, one after the other
(the second only if the run is before 3:00 AM Eastern, starting from `main` with the first already
merged). Items marked `[needs-james]` are never picked.

**Review gate:** each item's PR is checked by a separate reviewer agent that runs the checks
itself and judges the diff against the item and these rules. If it approves, the run merges the PR
into `main`. If it asks for changes, the run fixes them and the same reviewer looks again, with
**at most 3 reviews per item**. After that the PR stays open, the item is marked as needing James,
and the morning notification lists the unresolved issues in a line or two. Items that need James's
judgment, or whose checks keep failing, are never merged.

**Alternation rule:** Phase 0 items are documents only (research and design). If the last
item in `LOG.md` (including one done earlier the same night) was a Phase 0 item, pick the first
eligible item from the other phases next; otherwise pick the first eligible Phase 0 item. If the preferred kind has nothing
eligible, take the other kind. This way the research and design docs come out while testing
continues.

**Status keys:** `[ ]` ready · `[x]` merged (James ticks this; the run also records merges on `nightly-state`, so an
unticked item it merged is never picked again) · `[needs-james]` needs a
decision first · `[james]` James is doing this one himself · `[skip]` parked. Runs only pick `[ ]`.

**Names, not codes:** every item has a plain name. PR titles, notifications and reports lead with
the name, and the code (T1, R1…) appears only in brackets after it, e.g. "Set up Vitest (T1)".

**Accounts and keys (James-only setup):** when an item needs an account, API key, domain or anything
else only James can create, the run builds everything it can **before** the account exists (behind
mocks and an env flag that defaults to off), and writes or updates a setup guide in
`docs/setup/<service>.md`: why it's needed, step-by-step signup, cost/free tier, which env vars to fill
in and where, and how to check it works. That night's notification starts with
`🔑 ACCOUNT SETUP NEEDED`.

**Every code item must:** ship with tests, pass `tsc --noEmit` + `npm run lint` + all test
suites, stay under ~400 changed lines, add no runtime dependencies (dev deps OK if
listed in the PR) unless the item says otherwise, and not touch auth config, `.env*`,
`aws/`, or Docker files.

**Phase 0 (docs-only) items must:** change only files under `docs/`, link and date every
external source they rely on, separate facts from guesses, and end with a ranked list of
proposed TODO items (id, title, done-when, depends-on) for James to accept. No tests needed.

---

## Phase 0 — Research & design (docs only)

### R1 · Research: automated grocery ordering  `[x]`
- Deliverable: `docs/research/grocery-automation.md`.
- Goal: meal plan → ingredient basket at a store the user picks → approval email → order
  delivered. Find out what's actually possible.
- Cover: which grocers/delivery platforms have public APIs and what each allows (product search,
  cart, checkout/payment), developer access requirements and costs; fallbacks where no API
  exists (shareable cart/list links, "tap to finish checkout", browser automation, with ToS and
  fragility risks stated plainly); ingredient → product matching (quantities, units,
  substitutions); the approval email (provider, secure one-click approve/reject link, expiry,
  what happens if no reply); payment and liability concerns.
- End with: a recommended architecture, an honest "fully automatic vs. human-finishes-checkout"
  verdict, and proposed B-items.
- Depends on: —

### R2 · Research: replacing Gemini  `[x]`
- Deliverable: `docs/research/llm-alternatives.md`.
- First document what the app needs from the LLM today (`lib/llm.ts`, `app/api/llm/route.ts`,
  `app/api/chat/route.ts`): streaming, the `<meal_action>` structured-output contract, system
  prompt size, timeout.
- Compare hosted options (at least Anthropic Claude, OpenAI, Mistral, one cheap/open-weight host)
  on: monthly cost at this app's usage, structured-output reliability, streaming, latency.
- **Self-hosting section:** running an open-weight model locally (Ollama / llama.cpp / LM Studio)
  on a Mac vs. a home server: which models are good enough for the meal-action format, RAM/VRAM
  needs, tokens/sec, and how a deployed app would reach it (tunnel, uptime, security), plus a
  "dev uses local, prod uses hosted" option.
- End with a recommendation and migration steps (these become L2+).
- Depends on: —

### R3 · Research: fitness data integrations  `[x]`
- Deliverable: `docs/research/fitness-integrations.md`.
- Apple Health has no web API (HealthKit is on-device only). Compare the ways around that:
  an iOS Shortcuts automation that POSTs daily totals to our API, third-party aggregator services,
  a native companion app (React Native / Capacitor), Android Health Connect, and direct web APIs
  (Fitbit, Garmin, Strava, etc.).
- For each: data available (steps, active calories, workouts, heart rate), effort, cost,
  privacy/security, and whether it works for other users or only James.
- End with a recommendation and proposed A-items.
- Depends on: —

### R4 · Research: security scanning in CI (SAST, dependencies, DAST)  `[ ]`
- Deliverable: `docs/research/security-scanning.md`.
- Goal (James, 2026-12-15): find out which automated security scans are worth adding to the
  GitHub Actions CI from T8, and which aren't worth it for an app this size.
- Cover, for the Next.js/TypeScript app and the FastAPI service in `ml/`:
  - **SAST** (scanning the code): GitHub CodeQL (free on public repos), Semgrep, ESLint security
    rules, Bandit for Python. What each catches in this codebase (auth checks in API routes,
    Mongo query injection, unsafe LLM output handling), false-positive rate, CI time, cost.
  - **Dependency scanning:** Dependabot alerts/updates, `npm audit`, `pip-audit`, OSV-Scanner.
  - **Secret scanning:** GitHub secret scanning + push protection vs. gitleaks.
  - **DAST** (scanning the running app): OWASP ZAP baseline/API scan. Be honest about what it
    needs here: a running app with Google OAuth and MongoDB, which CI can't reach (no real
    services). Can it run against `next start` with mocks, a preview deploy, or not at all yet?
- Run the candidate tools locally against the repo where possible (no sign-ups, no accounts),
  and report real findings counts and run times.
- For each tool: blocking vs. report-only, and how to avoid a noisy CI that gets ignored.
- End with a recommendation and ranked proposed TODO items (e.g. `SEC1` CodeQL workflow,
  `SEC2` dependency audit job), each with done-when and depends-on.
- Depends on: T8

### W0 · Design: "Wrapped" + general stats engine  `[x]`
- Deliverable: `docs/design/wrapped.md`.
- Concept: a stats engine with pluggable **data sources** (meals, ratings, cookbook now; workouts,
  activity, anything later), where each source declares its records and the stats it can compute.
  "Wrapped" is one presentation of it, runnable any time for any date range.
- Include: an inventory of data that exists today (collections and fields) and its gaps; candidate
  stats per source; a data-source interface proposal (TypeScript); compute strategy (on demand vs.
  precomputed); UI concept (story-style swipeable cards); privacy.
- **Must include a numbered "Questions for James" section**, at minimum: planned vs. eaten meals
  (add an "eaten" check-off?), date ranges (calendar year vs. any range), fun vs. nutrition stats,
  per-user only vs. comparisons, sharing/export, which sources come first.
- Depends on: —

### G0 · Design: workout tracker (Caliber-style)  `[x]`
- Deliverable: `docs/design/workout-tracker.md`.
- Cover: data model (exercise, workout template, session, set: weight × reps, optional RPE/notes);
  exercise library source (seed list vs. user-created); units (lb/kg); screens (template builder,
  live logging on a phone with one tap per set and last session's numbers prefilled, history,
  per-exercise progress with estimated 1RM, weekly volume per muscle group); how it plugs into
  the W0 stats engine.
- **Must include a numbered "Questions for James" section.**
- Depends on: —

### K0 · Design: auto recipes + guided cook mode  `[x]`
- Deliverable: `docs/design/recipes-and-cook-mode.md`.
- Goal: every recommended/planned meal gets a full recipe automatically, and a cook mode walks
  through it step by step with built-in timers.
- Cover: where recipes come from (LLM-generated per meal, with a JSON schema: ingredients with
  amounts, steps with optional timer durations); validation and retry; storing (save into the
  cookbook `recipes` collection vs. a cache linked to the meal); the current `CookMode` /
  `Recipe.steps: string[]` and a backward-compatible migration to structured steps; timer UX
  (several timers at once, alerts/vibration, keeping timers running across steps, wake lock);
  cost per generated recipe.
- **Must include a numbered "Questions for James" section.**
- Depends on: —

### O0 · Design: leftover-aware meal planning  `[ ]`
- Deliverable: `docs/design/leftover-aware-planning.md`.
- Goal (James, 2026-12-07): choose and adjust the week's meals so ingredients overlap as much as
  possible and you're not left with half-used packages (half a bunch of cilantro, 3 of 6 tortillas).
- Cover: what data it needs (structured `{name, amount, unit}` ingredients, typical package sizes
  per ingredient and where those could come from, pantry staples); how to score a week (leftover
  waste, overlap, plus the existing preferences and macro targets); where it runs (ML service,
  LLM prompt constraints, or a deterministic optimizer); UX (a "use up your leftovers" suggestion
  vs. automatic swaps).
- **Must include a numbered "Questions for James" section.**
- Depends on: —

### SG1 · Setup guide: Instacart Developer Platform  `[ ]`
- Deliverable: `docs/setup/instacart.md` per the header's account rule (signup steps, key types,
  dev vs. production access, cost, env vars `INSTACART_API_KEY` etc., how to test).
- Notification starts with `🔑 ACCOUNT SETUP NEEDED`.
- Depends on: —

### SG2 · Setup guide: Resend (approval emails)  `[ ]`
- Deliverable: `docs/setup/resend.md`: account, verifying a sending domain (DNS records to add),
  free-tier limits, env vars, a test send. Note what to do if James has no domain yet.
- Notification starts with `🔑 ACCOUNT SETUP NEEDED`.
- Depends on: —

---

## Phase 1 — Test harness & CI

### T1 · Set up Vitest  `[x]`
- Add Vitest (dev dep) with a config that resolves the `@/` path alias from `tsconfig.json`.
- Add `"test": "vitest run"` and `"typecheck": "tsc --noEmit"` to `package.json`.
- One smoke test (e.g. `cn()` in `lib/utils.ts`) to prove the setup works.
- **Done when:** `npm test` and `npm run typecheck` both pass locally in a clean clone.
- Depends on: —

### T2 · Extract + test meal-plan validators  `[x]`
- Move `isValidIsoDate`, `validateNutrition`, `validateMeal`, `validateDayMeals` out of
  `app/api/meal-plan/route.ts` into `lib/validation.ts` (exported). **No behavior change.**
- Unit tests: valid inputs, each missing/wrong-typed field, bad dates, negative/NaN macros.
- **Done when:** route imports from `lib/validation.ts`; tests cover every branch.
- Depends on: T1

### T3 · Extract + test LLM action parsing  `[x]`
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


### H4 · Tighten meal and chat validation  `[ ]`
- The validator tests (meal-plan validators, LLM response parsing) pinned current gaps: negative or
  NaN macros, impossible dates (e.g. 2026-13-45), arrays where dates belong, and unknown extra
  fields kept. Fix them: reject non-finite or negative macros, require real calendar dates, and
  drop or reject unknown fields. Update the pinned tests to the new behavior in the same PR and
  list every behavior change in the PR body.
- Depends on: T2, T3

---

## Phase 4 — Cookbook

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

### F5 · Add a cookbook recipe to the meal-plan calendar  `[ ]`
- From a recipe, pick a day + meal slot → that slot's `Meal` gets the recipe's name and per-serving
  macros. **Decided (James, 2026-12-11): linked**: store `recipeId` on the meal, and show the
  recipe's current name/macros when it is displayed, so editing the recipe updates the calendar.
  If the recipe is deleted, the meal keeps its last copied values and drops the link.
- Tests: data layer + route tests for adding, the linked read path, and deleted-recipe fallback.
- Depends on: T5

### F6 · Save a chat-suggested meal into the cookbook  `[skip]`
- Covered by **Generated recipes in the cookbook (K7)** (James, 2026-12-12): every generated recipe
  gets a "Save to my cookbook" button.

### F7 · Weekly shopping list from the meal plan  `[skip]`
- Merged into **Weekly grocery basket builder (B1)** (James, 2026-12-07).

---

## Phase 5 — New features

These stay `[needs-james]` until James approves the matching Phase 0 doc. Then he
flips them to `[ ]` (Claude can rewrite them from the approved doc first).

### L1 · LLM provider abstraction  `[ ]`
- Put `lib/llm.ts` behind a `LlmProvider` interface (`chat`, `chatStream`) chosen by an env var
  (default `gemini`). Gemini stays the only provider. **No behavior change.**
- Tests: provider selection, and the Gemini adapter with the SDK mocked.
- Depends on: S4

### L2 · Switch the chat to Claude Haiku  `[ ]`
- **Decided (James, 2026-12-11):** Claude Haiku is the target, picked on quality and cost (no need
  to run it on his own hardware). See `docs/research/llm-alternatives.md` → "Decisions".
- **Decided (James, 2026-12-14):** the nightly run may build it. Call Anthropic's API with plain
  `fetch` (no SDK, no new dependency), as a second provider behind L1's interface, **off by default**
  until `ANTHROPIC_API_KEY` exists. Write `docs/setup/anthropic.md` per the header's account rule.
- Tests with `fetch` mocked; nothing reaches Anthropic.
- Depends on: L1, R2

### Recipes + cook mode (decided 2026-12-12, see `docs/design/recipes-and-cook-mode.md` → "Decisions")
Recipes are generated **only when you tap "Get recipe"** on a planned meal (never automatically), saved
as `source: "generated"` recipes hidden from the cookbook until you tap "Save to my cookbook", and
linked to the meal by `recipeId`. Servings default to 1. US units. 30 generations/day per user, with
an unlimited allowlist for James's testing. The recipe's macros win over the planned meal's.

### K5 · Keep cook mode's screen awake  `[ ]`
- `CookMode` loses its wake lock when the page is hidden (switching apps) and never asks again.
  Move the wake-lock logic into a small hook that re-requests it on `visibilitychange`.
- Tests: the hook with a mocked `navigator.wakeLock` (request on mount, re-request when visible
  again, release on unmount, no crash when unsupported).
- Depends on: T1

### K1 · Structured recipe steps  `[ ]`
- `RecipeStep = { text: string; timerSeconds?: number; timerLabel?: string }`. Stored type
  `steps: (string | RecipeStep)[]`; every reader goes through `normalizeSteps()`; every writer
  writes `RecipeStep[]`. No migration script. Cookbook routes validate steps (text ≤ 500 chars,
  integer timer 5–21600 s, label ≤ 40 chars). `RecipeForm` gets an optional timer per step.
- Tests: `normalizeSteps` (strings, objects, mixed), route validation, old recipes still render.
- Depends on: K0, T4

### K2 · Cook mode timers  `[ ]`
- Pure reducer in `lib/cookTimers.ts` storing each timer's absolute `endsAt` (start, pause, resume,
  reset, dismiss, tick). Several timers at once in a tray; timers keep running across steps and are
  saved to `localStorage` per recipe. Alerts: sound (Web Audio, unlocked on the Start tap),
  on-screen banner with Dismiss / +1 min, `navigator.vibrate` where it exists (not iOS). **No push
  notifications for now** (James, 2026-12-12).
- Tests: the reducer, incl. restore from storage and marking done from `endsAt`.
- Depends on: K1, K5

### K6 · Timer suggestions from step text  `[ ]`
- Pure `findDurations(text)` ("simmer 10 minutes", "bake 25–30 min" → lower bound, "1 hour") and a
  one-tap "start 10:00 timer" in cook mode for steps without a timer.
- Tests: minutes, hours, ranges, mixed, no match.
- Depends on: K2

### K3a · Recipe generation: schema + validator  `[ ]`
- `GeneratedRecipe` type and JSON schema (design doc §4), and `validateGeneratedRecipe()` in
  `lib/validation.ts`: types and bounds, NaN/negative rejected, unknown fields dropped, allergy and
  disliked-ingredient substring check, US unit list. No LLM call yet.
- Tests for every rule.
- Depends on: K1

### K3b · Recipe generation API  `[ ]`
- `POST /api/recipes/generate { weekStartDate, date, mealType }`, called **only by the "Get recipe"
  button**. Loads the meal from the user's own plan; reuses the user's last generated recipe with
  the same name (with a "make a different version" option); one retry with the errors fed back;
  saves as `source: "generated"` and sets `meal.recipeId`. Servings default to the user's
  `defaultServings` preference (1 if unset).
- If the recipe's per-serving calories differ from the planned meal, **the recipe's macros win**
  (under F5 linking the meal shows the recipe's current macros).
- Daily cap of **30 generations per user**, skipped for emails listed in a new env var
  `RECIPE_UNLIMITED_EMAILS` (comma-separated; for James's testing). The PR lists the new env var
  so James can add it to `.env.example` and CLAUDE.md.
- Tests with the LLM provider mocked: 401, 400, valid, invalid-then-valid, invalid twice → 502,
  reuse by name, cap → 429, allowlisted email not capped.
- Depends on: K3a, L1, F5

### K4 · "Get recipe" and "Cook" on calendar meals  `[ ]`
- A **Get recipe** button on planned meals without a recipe (calls K3b, with a loading state) and a
  **Cook** button once one exists, opening `CookMode`. "Done!" offers Mark as cooked (F3).
- Verify-by-hand list in the PR.
- Depends on: K2, K3b, F3

### K7 · Generated recipes in the cookbook  `[ ]`
- Generated recipes are hidden from the cookbook by default; a filter (`All · Mine · Generated`)
  shows them, and **Save to my cookbook** sets a `savedToCookbook: true` flag (keeping
  `source: "generated"` so reuse-by-name still works). Replaces F6.
- Tests: data layer filters (always by `userId`) and the save route.
- Depends on: K3b

### K8 · Servings through the chat  `[ ]`
- New preference `defaultServings` (integer 1–12, default 1) on the profile. In the meal chat you
  can change it permanently ("I'm cooking for 2 from now on") or for one meal ("make Friday's
  dinner for 4"): a per-meal `servings` on `set_meal`, and a way for the chat to update the
  preference (e.g. a new `set_preference` action, validated like the others).
- Tests: preference validation, parser/validator for the new fields and action (mocked LLM output).
- Depends on: K3b, T3

### Workout tracker (decided 2026-12-12, see `docs/design/workout-tracker.md` → "Decisions")
Strength only (cardio comes from Apple Health), free-exercise-db seed + your own exercises, lb by
default with a kg/lb toggle (stored as kg), RPE/notes behind "more", main muscle = 1 set and helper
muscles = ½, online-only logging until F1, a weekly goal (default 3), templates only, Epley e1RM.

### G8 · Protect `/workouts` in `middleware.ts`  `[x]`
- James adds `"/workouts/:path*"` and `"/workouts"` to the `matcher` in `middleware.ts` (the nightly
  run may not touch that file). Tick `[x]` when done; the workout pages (G3) wait on it.

### G1 · Workout data model + API  `[ ]`
- Interfaces from the design doc §3; `ExerciseData`, `WorkoutTemplateData`, `WorkoutSessionData`,
  all filtered by `userId`, with mocked-Mongo tests incl. cross-user isolation.
- `/api/workouts/templates` and `/api/workouts/sessions` (start, save sets, finish, list by range)
  with 401/400/200 route tests and strict validation (finite non-negative weight, integer reps
  0–100, RPE 6–10).
- Depends on: G0, T5

### G1b · Workout maths helpers  `[ ]`
- `lib/workouts/`: `toKg`/`fromKg`, `estimateOneRepMax` (Epley, sets over 12 reps excluded),
  `prefillSets(lastSession, template)`, `weeklyMuscleSets` (main = 1, helper = ½), PR detection.
  Pure unit tests with fixtures.
- Depends on: T1

### G2 · Exercise library (seed + search)  `[ ]`
- Filtered free-exercise-db JSON committed with its licence noted; idempotent import (upsert by
  slug); every seed exercise maps to ≥ 1 muscle group (tested);
  `GET /api/workouts/exercises?q=&muscle=&equipment=` returns your own + seed; create/archive your
  own exercise. Tests.
- Depends on: G1

### G3 · Workout template builder UI  `[ ]`
- `/workouts` home + template create/edit/reorder/delete; library search sheet. Verify-by-hand list.
- Depends on: G2, G8

### G4a · Live logging: sets and prefill  `[ ]`
- Session screen with sets prefilled from last time, one-tap complete that saves, steppers,
  add/remove set/exercise, finish summary. Online only, with a "not saved, retrying" badge.
  Prefill logic tested via G1b.
- Depends on: G3, G1b

### G4b · Live logging: rest timer + keep screen on  `[ ]`
- End-time-based rest timer with vibrate (where supported) and visual alert; wake lock with the
  visibility re-request (reuse K5's hook if it exists); retry badge for failed saves. Timer maths
  unit-tested.
- Depends on: G4a

### G5 · History + per-exercise progress (est. 1RM)  `[ ]`
- History list, read-only session view with edit, exercise page with e1RM / best set / volume chart
  (plain SVG) and table. Chart data shaping unit-tested.
- Depends on: G4a

### G6 · Weekly summary  `[ ]`
- Sets and volume per muscle group, sessions vs. the weekly goal (profile setting, default 3), week
  streak. Pure functions tested.
- Depends on: G5

### G7 · Finished sessions into daily activity  `[ ]`
- On finish, upsert a `strength` workout into A1's daily activity with `source: "app"`, so the meal
  chat can see it (kept compact, see A5). Test the upsert shape.
- Depends on: G1, A1

### Wrapped (decided 2026-12-11, see `docs/design/wrapped.md` → "Decisions")
Planned meals count as eaten unless marked skipped; presets + custom date range; fun cards first,
then nutrition; your own data plus "vs. your previous period"; share a card as an image; menu
entry any time + a December dashboard banner; no meal-swap history.

### W1 · Stats engine: types + registry  `[ ]`
- `lib/stats/types.ts` and `lib/stats/registry.ts` as in the design doc §4. Tests: registering
  sources, duplicate ids rejected, one failing source skipped without breaking the rest, `only` filter.
- Depends on: T1

### W2 · Meals stats source  `[ ]`
- `MealPlanData.getPlansInRange` (always filtered by userId; mocked-Mongo test) and the meal stats
  in the design doc §3. **Counting rule (James): a past planned meal counts as eaten unless it is
  marked skipped.** Unit tests on a fixture week, incl. empty range and missing optional macros.
- Depends on: W1, T4

### W3 · Ratings stats source  `[ ]`
- `MealRatingData.getRatingsInRange` + rating stats (count, average, distribution, favourite), and
  the optional `mealType` snapshot on new ratings as in the design doc. Unit tests.
- Depends on: W1, T4

### W8 · Mark a planned meal as skipped  `[ ]`
- `skipped?: boolean` (+ `skippedAt`) on `Meal`; validators (lib/validation.ts) updated; a
  "Skipped" toggle on calendar meals, persisted. The meals source excludes skipped meals. Tests.
- Depends on: W2, T5

### W5 · Stats API for any date range  `[ ]`
- `GET /api/stats` with session check, strict date parsing, a 366-day cap, a `sources` filter, and
  a `compare=previous` option returning the same stats for the previous equal-length period.
  Route tests for 401 / 400 / 200.
- Depends on: W2, T5

### W6 · Wrapped UI (story cards)  `[ ]`
- `/wrapped` page: fun cards first, then a nutrition section; "vs. previous period" deltas; range
  presets (this year, last year, this month, last 30 days) + a custom from/to picker; skip rules
  for empty stats; reduced-motion support. Menu entry, plus a dashboard banner in December.
  Unit test for the card script / skip logic; "verify by hand" list in the PR.
- Depends on: W5

### W7 · Share a Wrapped card as an image  `[ ]`
- Client-side card → PNG, `navigator.share` with a download fallback. No public links.
- Depends on: W6

### W9 · Activity stats source  `[ ]`
- Steps / active calories / workouts stats from the activity data.
- Depends on: W1, A1

### W3b · Cookbook stats source  `[ ]`
- Recipes added, favourites, tags; times cooked once "Mark as cooked" exists.
- Depends on: W1, F3

### W4 · Workouts stats source  `[ ]`
- `workoutsSource` with the stats in `docs/design/workout-tracker.md` §7 (sessions, volume, PRs);
  `compute` unit-tested on a fixture month, incl. warm-ups and unticked sets excluded.
- Depends on: W1, G1, G1b

### Fitness data (decided 2026-12-10, see `docs/research/fitness-integrations.md`)
Apple Health via an iOS Shortcut is the only source for now. Build everything source-neutral
(every record carries a `source`) so other providers can be added later without rework.
Whether activity changes the daily calorie target is a per-user setting, never automatic by default.

### A1 · Daily activity data model  `[ ]`
- `DailyActivity` in `lib/interfaces.ts`: one record per `(userId, date, source)` with `steps`,
  `activeCalories`, `workouts[]` (type, start, durationMinutes, calories) and `receivedAt`.
- `ActivityData` in `lib/datalayer.ts`: `upsertDay(userId, date, source, data)` and
  `getRange(userId, from, to)`. Every query filtered by `userId`.
- **Done when:** tests with mocked Mongo assert the exact filters/updates for both methods,
  including that one user can't read or overwrite another's data.
- Depends on: T4

### A2 · Activity ingest tokens  `[ ]`
- Profile page: create, list and revoke personal ingest tokens (for the Shortcut). The token is
  shown once; only its SHA-256 hash is stored. Use the same session check as the other routes
  (S2 converts it later).
- **Done when:** tests cover create, hash-only storage, revoke, and cross-user isolation.
- Depends on: A1, T5

### A3 · Activity ingest API  `[ ]`
- `POST /api/activity/ingest` with `Authorization: Bearer <ingest token>` (no NextAuth session).
  Accepts up to 14 days of `{date, steps, activeCalories, workouts[]}`; re-sending a day
  overwrites it. Strict validation (real dates, non-negative finite numbers, sane maxima).
- **Done when:** tests cover 401 for missing/bad/revoked tokens, 400 for bad bodies (data layer
  never called), and idempotent upserts.
- Depends on: A2

### A4 · Apple Health Shortcut guide  `[ ]`
- `docs/setup/apple-health-shortcut.md`: exact Shortcut actions, the JSON shape A3 expects,
  pasting the token, and the locked-phone caveat (run it when the phone is usually unlocked).
- **Done when:** the guide's sample payload is checked against A3's validator by a test.
- Depends on: A3

### A5 · Activity on the dashboard + meal chat context  `[ ]`
- Dashboard card with recent steps and active calories. The LLM system prompt includes the
  last 3 days of activity when present (added in the current route; S4 moves it later).
  Display and context only: never changes the calorie target.
- **Keep it compact (James, 2026-12-12):** at most one short line per day, last 3 days only, only
  days with activity, and never set-by-set workout detail, e.g.
  `Thu: 8,412 steps, 520 active kcal; strength 50 min, 18 sets (chest, triceps)`.
- **Done when:** tests cover the prompt text with and without activity data.
- Depends on: A3

### A6 · Calorie target adjustment setting  `[ ]`
- Per-user preference: `off` | `show` (default) | `adjust`. In `adjust`, the day's target rises by
  a user-chosen share of active calories (e.g. 50%), capped at a user-chosen maximum.
- The adjustment is a pure function with unit tests; the meal chat gets the adjusted target only
  in `adjust` mode. Profile page UI for the setting.
- **Done when:** preference validation, the pure function (share, cap, no activity, each mode)
  and the prompt behavior are tested.
- Depends on: A5

### A7 · Google Health / Fitbit provider  `[skip]`
- Parked (James, 2026-12-10: Apple Health is enough for now). Would need Google's restricted-scope
  review and `docs/setup/google-health.md`.

### A8 · Strava workouts provider  `[skip]`
- Parked. New Strava apps are limited to the developer's own account.

### A9 · Native companion app  `[skip]`
- Parked until the app has other users. Needs its own design doc first.

### Grocery ordering (decided 2026-12-07, see `docs/research/grocery-automation.md`)
Goal: works with any store the user picks, with as much coverage as possible. Instacart is the
default (it covers Wegmans and many other chains), a plain shopping list is the universal
fallback, and the Kroger direct cart is an extra provider. The user always finishes checkout.

### B1 · Weekly grocery basket builder  `[ ]`
- Pure function: a week's meal plan → one merged ingredient list (combine same ingredient across
  meals, convert units, skip pantry staples). Replaces the old cookbook "weekly shopping list" idea.
- Unit-tested heavily (unit conversion, merging, empty days, meals without structured ingredients).
- Depends on: T1

### B2 · Structured ingredients from the meal chat  `[ ]`
- The LLM's `<meal_action>` meals include `ingredients: {name, amount, unit}[]` and an optional
  `cuisine` string (James, 2026-12-11: for Wrapped's "top cuisine"). Update the prompt,
  the parser/validator (from T3), `lib/interfaces.ts`, and stay backward compatible with old meals.
- Tests with mocked LLM output, including malformed amounts and units.
- Depends on: T3

### B3 · Grocery provider layer: plain list + Instacart  `[ ]`
- `GroceryProvider` interface. `PlainListProvider` (always works) and `InstacartProvider` (hosted
  shopping-list link), the latter behind `INSTACART_API_KEY`: off and fully mocked until the key exists.
- Depends on: B1, SG1

### B4 · Basket review + approval page  `[ ]`
- A review page for the week's basket. Approval only happens on a POST (email scanners pre-click
  links), with hashed single-use tokens that expire after 48 h. If nobody approves, nothing happens.
- Depends on: B3

### B5 · Approval email  `[ ]`
- Send the review link via Resend (plain `fetch`, no SDK), behind `RESEND_API_KEY`: off and mocked
  until the account exists.
- Depends on: B4, SG2

### B6 · Sunday basket job  `[ ]`
- A weekly job that builds next week's basket and sends the approval email **on Sunday** (time
  configurable, default Sunday morning Eastern). Safe to run twice (doesn't send duplicates).
- Depends on: B5

### B8 · Pantry staples list  `[ ]`
- Per-user list of things they always have (salt, oil…), excluded from baskets.
- Depends on: B1

### B2b · Leftover-aware planning  `[needs-james]`
- Build from the approved O0 design.
- Depends on: O0, B2

### B7 · Kroger direct-cart provider  `[ ]`
- For Kroger-family stores: add items straight into the user's real Kroger cart via OAuth.
  Write `docs/setup/kroger.md` first (account rule). Lowest grocery priority.
- Depends on: B3

---

## Needs James
_The nightly run lists questions here in its PR description, not in this file.
James moves answers into the relevant item._
