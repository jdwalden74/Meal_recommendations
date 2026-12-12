# Design: auto recipes + guided cook mode (K0)

_Written by the nightly task on 2026-12-12. Status: **draft for James's review**. Nothing here is
built yet. K1–K4 stay `[needs-james]` until the questions in §10 are answered._

## 1. Summary

- **Every planned meal can get a full recipe on demand.** When you tap "Cook this" (or "Get
  recipe") on a calendar meal that has none, the server makes **one separate, non-streaming LLM
  call** that returns a recipe as **schema-constrained JSON**. It does not go inside the chat's
  `<meal_action>` blocks, which would make every chat reply 5–20× longer and slower.
- **Recipe shape:** the existing `Recipe` (`ingredients: {name, amount, unit}[]`, `servings`,
  per-serving `macros`) plus **structured steps** `{ text, timerSeconds?, timerLabel? }[]`. Old
  `string` steps keep working through one `normalizeSteps()` read function, so **no database
  migration is needed**.
- **Validation:** a hand-written validator in `lib/validation.ts` (no new dependency; `zod` isn't in
  `package.json`) plus sanity checks: positive finite amounts, timers between 5 s and 6 h, ≤ 40
  ingredients and ≤ 30 steps, and per-serving calories within ±20 % of the meal's planned
  calories. **One retry** that feeds the errors back, then a friendly "couldn't make a recipe"
  error. Nothing invalid is ever stored.
- **Storage: save it as a normal cookbook recipe** (`recipes` collection) marked
  `source: "generated"`, and link the meal to it with `recipeId`. This is the same link James
  already chose for "Add a cookbook recipe to the calendar" (F5, "linked", 2026-12-11), so the
  calendar, cook mode, shopping lists and Wrapped all use one code path. Whether generated recipes
  show in the cookbook straight away is **Question 2**.
- **Cook mode timers:** a pure **reducer** (unit-testable) that stores each timer's **absolute end
  time**, so timers keep running across steps, through screen locks and page reloads (persisted in
  `localStorage`). Several timers run at once in a tray at the bottom. Alerts are sound + on-screen
  flash everywhere, plus vibration **on Android only** (iOS Safari has no `navigator.vibrate`).
- **Wake lock fix:** today's `CookMode` requests a wake lock once and never gets it back after you
  switch apps (browsers drop it when the page is hidden). Re-requesting on `visibilitychange` is a
  small, independent fix.
- **Cost:** about **$0.0004 per generated recipe** with either Gemini 2.5 Flash-Lite (today) or
  Claude Haiku 5.5 (the chosen future model): roughly **1 cent per fully planned week** (21 meals).
  _Estimate, see §8._
- **10 questions for James** in §10; proposed items in §11.

## 2. What exists today

| Piece | Where | Today |
|---|---|---|
| Planned meal | `Meal` in `lib/interfaces.ts` | `name`, `type`, `description?`, `nutrition`, `ingredients?: string[]` (free text, no amounts), no link to a recipe. |
| Cookbook recipe | `Recipe` in `lib/interfaces.ts`, `RecipeData` in `lib/datalayer.ts`, `/api/cookbook` | Structured `ingredients: {name, amount, unit}[]`, `steps: string[]`, `servings`, per-serving `macros`, `tags`, `isFavorite`, `lastCooked?`. Always filtered by `userId`. |
| Recipe validation | `POST /api/cookbook` | Only checks `steps` is an array; step contents and ingredient shapes aren't checked (H2 covers this). |
| Cook mode | `components/cookbook/CookMode.tsx` | Full-screen, one step at a time (`steps[stepIndex]`), progress dots, Previous/Next/Done. Wake lock requested **once on mount**. No timers. Opened from `RecipeBook.tsx`. |
| Recipe editor | `components/cookbook/RecipeForm.tsx` | One text box per step. |
| LLM | `lib/llm.ts` (`chat`, `chatStream`), Gemini 2.5 Flash-Lite | `chat()` (non-streaming) exists but no route uses it (only `scripts/test-llm.ts`); no structured-output config. |

Decisions already made that this design follows:

- **F5 (James, 2026-12-11):** a calendar meal links to a recipe by `recipeId`, and shows the
  recipe's current name/macros. If the recipe is deleted, the meal keeps its last copied values.
- **R2 decisions (James, 2026-12-11):** Claude Haiku is the target model, but the switch (L2) is
  James's to oversee. So recipe generation must go through the **L1 provider interface** and work
  on Gemini first. No new SDK.
- **B2 (ready):** meal-chat meals will gain structured `ingredients: {name, amount, unit}[]`. A
  generated recipe can reuse those as a starting point (§3.3).
- **Wrapped:** a cooked count would feed the cookbook stats (W3b, via F3 "Mark as cooked").

## 3. Where recipes come from

### 3.1 Options

| Option | How | Pros | Cons |
|---|---|---|---|
| **(a) On demand, separate call** (recommended) | `POST /api/recipes/generate { weekStartDate, date, mealType }` when the user opens the meal | Only pays for meals you actually cook; the chat stays fast; easy to retry | First open waits ~3–8 s _(estimate)_ |
| (b) Eager, after each plan change | After the chat saves meals, generate recipes for all of them in the background | Recipe is ready when you open it | Pays for meals you swap or never cook; 21 calls after "plan my week"; needs a job runner (none exists; Vercel functions end with the request) |
| (c) Inside the chat's `<meal_action>` | Ask the chat model to add steps to every meal | One call | Chat replies become very long (a week = 21 recipes), slower, more likely to hit the 25 s timeout, more parse failures |

**Recommendation: (a)**, plus an optional "prepare tomorrow's recipes" button later if the wait
bothers you (**Question 3**).

### 3.2 Request flow

1. The client asks for the recipe of one meal slot. The server loads that meal from **the signed-in
   user's own plan** (never trusts a meal object from the client), plus the user's preferences.
2. If the meal already has a `recipeId` whose recipe still exists → return it (no LLM call).
3. Otherwise, check for a **reusable recipe**: same user, `source: "generated"`, same normalized
   name (lower-case, trimmed, collapsed spaces). If found → link and return it (**Question 4**).
4. Otherwise call the LLM (§4), validate (§5), save (§6), set `meal.recipeId`, return it.
5. A per-user limit (e.g. 30 generations/day, **Question 7**) protects the bill.

### 3.3 Prompt inputs

- Meal name, type, description, planned per-serving nutrition, and ingredients if the meal has
  them (free-text today, structured after B2).
- **Hard constraints from preferences:** allergies, dietary restrictions, disliked ingredients,
  `maxCookTimeMinutes` if set. Same wording as the chat's "HARD CONSTRAINTS" section.
- Servings: default from **Question 5**.
- The JSON schema (§4) and the rules: metric or US units (**Question 6**), one action per step,
  `timerSeconds` only for passive waiting (simmer, bake, rest), not for "chop the onions".

## 4. Recipe JSON schema

TypeScript shape the LLM must return (server adds `userId`, dates, `source`, etc.):

```ts
// lib/interfaces.ts (proposed)
export interface RecipeStep {
  text: string;            // one instruction, ≤ 500 chars
  timerSeconds?: number;   // integer, 5 ≤ n ≤ 21600 (6 h); only for passive waits
  timerLabel?: string;     // short name for the timer tray, e.g. "Simmer sauce", ≤ 40 chars
}

export interface GeneratedRecipe {
  title: string;                    // ≤ 120 chars
  servings: number;                 // integer 1–12
  ingredients: RecipeIngredient[];  // 1–40 items; amount > 0 and finite; unit from a fixed list or ""
  steps: RecipeStep[];              // 1–30 items
  macros: NutritionalInfo;          // per serving
  totalTimeMinutes: number;         // integer 1–600
  tags: string[];                   // ≤ 8, each ≤ 30 chars
}
```

The same shape as JSON Schema is sent to the model (Gemini: a JSON `response_format`/schema;
Claude: `output_config.format`, per the R2 research). **Both providers say you still need to
validate the values**: Gemini's docs say output is valid JSON but `minLength`, `maxLength`,
`minProperties`, `maxProperties`, `uniqueItems` and `contains` aren't enforced and are stripped
from the schema ([Gemini structured outputs][gem-so]). So the length limits above are checked in
our code, not trusted to the model.

**Units list** (proposed): `g, kg, ml, l, tsp, tbsp, cup, oz, lb, piece, clove, can, pinch, ""`.
Keeping it short makes the B1 basket builder's unit conversion simpler.

## 5. Validation and retry

`validateGeneratedRecipe(x): { ok: true; recipe } | { ok: false; errors: string[] }` in
`lib/validation.ts`, unit-tested like T2/T3:

- **Types and bounds** from §4. Reject NaN/Infinity/negative numbers (H4 fixes the same gap for
  meals).
- **Unknown fields dropped** (only known fields are copied, as the ratings and preferences routes
  already do).
- **Calorie sanity:** per-serving `macros.calories` within **±20 %** of the meal's planned
  calories. If it's off, keep the recipe but **overwrite the meal's numbers with the recipe's?**
  Or reject? → **Question 8.** _(The ±20 % figure is a guess, to tune with real outputs.)_
- **Allergy check:** case-insensitive substring match of each ingredient name against the user's
  allergies and disliked ingredients. A hit counts as a validation error (so it triggers the
  retry). This is a safety net, not a guarantee: "butter" doesn't match the allergy "dairy". The
  recipe page always shows a "check ingredients for allergens" note.
- **Retry:** at most **one** retry, sending the error list back ("Your last answer had these
  problems: …"). After that → `502 { error: "Couldn't create a recipe for this meal. Try again." }`.
  Two calls maximum per request, which caps cost.
- **Timeout:** 25 s total, like the chat, through the future timeout config (R2 follow-up).

## 6. Storing

| Option | How | Pros | Cons |
|---|---|---|---|
| **(a) Save into `recipes`** (recommended) | New fields on `Recipe`: `source?: "manual" \| "generated"` (missing = manual), `generatedFrom?: { mealName, model, createdAt }`. Meal gets `recipeId` (the F5 field). | One recipe type everywhere: cook mode, servings scaler, shopping list, "Mark as cooked", Wrapped's cookbook stats. Editing the recipe fixes it for every meal that links to it (F5 behavior). | The cookbook fills up with generated recipes unless they're hidden (**Question 2**). |
| (b) Separate `recipeCache` collection keyed by meal | Only cook mode reads it; a "Save to cookbook" copies it | Cookbook stays curated | A second recipe type and code path; F5 linking doesn't apply; F6 ("save a chat meal to the cookbook") is still needed |

**Recommendation: (a).** With a filter in the cookbook (`All · My recipes · Generated`) and a
"Save to my cookbook" button that just flips `source` to `"manual"` (and maybe favourites it),
this also **covers F6** ("Save a chat-suggested meal into the cookbook"), which TODO.md already
says is likely covered by K3.

Data layer: `RecipeData.findGeneratedByName(userId, normalizedName)` (filter
`{ userId, source: "generated", nameKey }`), with a `nameKey` field stored at creation. Every query
stays filtered by `userId`, matching the T4 tests.

## 7. Structured steps and cook mode

### 7.1 Backward-compatible migration (K1)

- `Recipe.steps: (string | RecipeStep)[]` in the stored type; everything that **reads** goes
  through `normalizeSteps(steps): RecipeStep[]` (`"Boil water"` → `{ text: "Boil water" }`).
- Everything that **writes** (the cookbook API, the generator, `RecipeForm`) writes `RecipeStep[]`.
- No migration script: old recipes become structured the next time they're saved. (A one-off
  script could convert them all, but it isn't needed.)
- `RecipeForm`: each step gets an optional "⏱ timer" field (minutes + seconds) and an optional
  label.
- **Timer suggestions for old recipes:** a pure function that finds durations in the step text
  ("simmer for 10 minutes", "bake 25–30 min", "1 hour") and offers them as a one-tap timer in cook
  mode. For ranges, use the lower number. Optional (**Question 9**).

### 7.2 Timer behavior (K2)

State lives in a reducer (`lib/cookTimers.ts`) so it can be tested without a browser:

```ts
type Timer = {
  id: string; stepIndex: number; label: string;
  durationMs: number;
  endsAt: number | null;      // epoch ms while running
  remainingMs: number;        // while paused / not started
  status: "idle" | "running" | "paused" | "done";
};
type Action =
  | { type: "start" | "pause" | "resume" | "reset" | "dismiss"; id: string; now: number }
  | { type: "tick"; now: number };   // marks timers done when now >= endsAt
```

- **Absolute end times, not counting down.** Browsers slow or stop `setInterval` in background
  tabs and on locked phones, so a countdown loop drifts. With `endsAt`, the remaining time is
  always `endsAt - Date.now()`, correct after any pause in JavaScript. _(Background throttling is
  well-known browser behavior; exact limits vary by browser and aren't sourced here.)_
- **Several at once:** each step's timer is independent. Starting a timer doesn't change steps.
  A **timer tray** pinned above the Previous/Next buttons shows every running timer (label + time
  left). Tapping one jumps to its step.
- **Survives navigation and reloads:** timers are saved to `localStorage` under
  `cook-timers:<recipeId>` (wrapped in try/catch) and restored when cook mode opens. Closing cook
  mode with timers still running asks "Stop 2 running timers?".
- **When a timer ends:**
  - On screen: the tray item flashes and a banner shows "Simmer sauce is done" with **Dismiss** and
    **+1 min**.
  - **Sound:** a short beep via Web Audio, repeating every few seconds until dismissed. iOS only
    plays audio after a user tap, so the audio context is unlocked on the "Start" tap.
    _(Unverified detail: whether iOS keeps playing while the screen is locked; the wake lock
    should keep it from locking.)_
  - **Vibration:** `navigator.vibrate` where it exists. **Not available on iOS Safari** in any
    version ([caniuse, Vibration][ciu-vib]), so on iPhone the sound and banner are the alert.
  - **System notifications:** not in the first version. On iOS, web notifications only work for a
    web app **added to the Home Screen**, with permission asked after a tap ([WebKit][webkit-push]),
    and there's no standard way for a web page to schedule a notification for later without a
    push server. **Question 10** asks whether that's worth doing later.
- **Wake lock:** keep the screen on while cook mode is open. The current code requests it once,
  but browsers **release it automatically when the page is hidden**, so after checking a text it's
  gone. Fix: re-request on `visibilitychange` when visible again, as MDN shows
  ([MDN, Screen Wake Lock][mdn-wl]). Wake lock is supported in all major browsers, including
  Safari, since 2024 ([web.dev][webdev-wl]) and needs HTTPS (fine on Vercel and `localhost`).
- **Accessibility:** big tap targets, timer time read as text (`aria-live="polite"` when a timer
  finishes), respects reduced motion for the flash.

### 7.3 "Cook this" from the calendar (K4)

A **Cook** button on a planned meal → `GET` its recipe (generate if missing, §3.2, with a loading
state that says what it's doing) → open `CookMode` with the recipe. "Done!" at the end offers
**Mark as cooked** (F3), which sets `lastCooked` and feeds the cookbook stats.

## 8. Cost per generated recipe

Token counts are **estimates**: input ≈ 800 tokens (instructions + schema + meal + preferences),
output ≈ 700 tokens (≈ 12 ingredients, 8 steps). Prices are the list prices recorded in
`docs/research/llm-alternatives.md` (retrieved 2026-12-08/09).

| Model | Input $/MTok | Output $/MTok | Per recipe | Per week (21 meals) | With 1 retry on 10 % of calls |
|---|---|---|---|---|---|
| Gemini 2.5 Flash-Lite (today) | 0.10 | 0.40 | $0.00036 | $0.0076 | +10 % |
| Claude Haiku 5.5 (chosen future model) | 0.10 | 0.50 | $0.00043 | $0.0090 | +10 % |

So even generating a recipe for every planned meal costs **about 1–4 cents a month for James**
(assuming 1–4 planned weeks). Reusing recipes by name (§3.2 step 3) cuts that further. The real
limit is the **per-user daily cap** (Question 7), which protects against a bug or abuse, not
normal use.

## 9. Privacy and safety

- Prompts include allergies and restrictions (already sent to Gemini by the chat today). Nothing
  new leaves the app.
- Generated recipes are the user's own documents, filtered by `userId` like every recipe.
- Food safety: the prompt asks for safe internal temperatures for meat, poultry and fish, and the
  recipe page says recipes are AI-generated and to check allergens. _(Wording to agree with James.)_

## 10. Questions for James

1. **When are recipes made?**
   (a) On demand when you open a meal (recommended) · (b) in the background for every planned meal
   · (c) inside the chat replies.
   _Recommendation: (a)._ Cheapest and keeps the chat fast; the wait is a few seconds once per meal.
2. **Do generated recipes show in the cookbook?**
   (a) Yes, mixed in, with a "Generated" badge · (b) hidden until you tap "Save to my cookbook",
   with a filter to see them · (c) a separate cache, never in the cookbook unless copied.
   _Recommendation: (b)._ The cookbook stays yours, and saving is one tap. This also covers F6.
3. **Prepare recipes ahead?**
   (a) No, on demand only · (b) a "prepare tomorrow's recipes" button · (c) automatically each
   evening for the next day (needs a scheduled job, like B6).
   _Recommendation: (a) now, (b) later if the wait annoys you._
4. **Reuse recipes for meals with the same name?** ("Chicken stir-fry" planned twice.)
   (a) Yes, reuse your last generated recipe with that name · (b) always make a fresh one ·
   (c) reuse, with a "make a different version" button.
   _Recommendation: (c)._
5. **Default servings for a generated recipe?**
   (a) 1 · (b) 2 · (c) a new "household size" preference · (d) 4 for dinners, 1 otherwise.
   _Recommendation: (c), defaulting to 2._ Macros stay per serving either way, so meal-plan totals
   don't change.
6. **Units in generated recipes?**
   (a) US (cups, oz, lb) · (b) metric (g, ml) · (c) a user preference.
   _Recommendation: (a) for now_ (US user), with the unit list in §4 so (c) is easy later.
7. **Daily limit on generated recipes per user?**
   (a) 30/day · (b) 100/day · (c) none.
   _Recommendation: (a)._ Far above normal use, stops runaway loops.
8. **When the recipe's calories don't match the planned meal (more than ±20 %):**
   (a) reject and retry · (b) keep the recipe and update the meal's nutrition to match it ·
   (c) keep both and show a small "recipe differs from plan" note.
   _Recommendation: (b)._ The recipe is more detailed, so its numbers are likely better, and the
   day's totals stay honest. One retry first if it's off by more than 50 %.
9. **Suggest timers for old recipes from their text** ("simmer 10 minutes" → a timer button)?
   (a) Yes · (b) no, only timers you set in the editor or that generated recipes include.
   _Recommendation: (a)._ Small pure function, easy to test.
10. **Timer alerts when the phone is locked or the app is in the background?**
    (a) Sound + vibration (Android) + on-screen only, and keep the screen on (recommended for now) ·
    (b) later, add real notifications for the installed (Home Screen) app, which needs push
    infrastructure · (c) never.
    _Recommendation: (a) now; revisit (b) only if you actually miss timers._

## Decisions (James, 2026-12-12)

1. **When recipes are made: on request only.** A dedicated **"Get recipe"** button on a planned
   meal. Nothing is generated just by opening a meal or planning it; if you already know how to
   cook something, you never tap it. Any generated recipe can be saved (see 2).
2. **Cookbook: (b).** Generated recipes are hidden until you tap "Save to my cookbook", with a
   filter to see them. Saving sets a `savedToCookbook` flag and keeps `source: "generated"`, so
   reuse by name (4) still works.
3. **Prepare ahead: (a).** No, on demand only.
4. **Same meal name: (c).** Reuse the last generated recipe, with a "make a different version" button.
5. **Servings: (c), starting at 1.** A `defaultServings` preference, default **1**. You can change
   it through the meal chat, either permanently ("cooking for 2 from now on") or for a single meal
   ("make Friday's dinner for 4").
6. **Units: (a) US, for now.**
7. **Daily limit: (a) 30 per user, for now**, with an allowlist (env var
   `RECIPE_UNLIMITED_EMAILS`) so James can test without a limit.
8. **Calories differ from the plan: (b).** The recipe's macros win. Under F5's linking the meal
   shows the recipe's current macros, so this needs no separate overwrite.
9. **Timer suggestions from step text: (a) yes.**
10. **Background alerts: (a).** Sound, Android vibration and on-screen alerts with the screen kept
    awake. No push notifications for now.

## 11. Proposed TODO items (ranked)

| # | Code · name | Done when | Depends on |
|---|---|---|---|
| 1 | **K5 · Keep cook mode's screen awake** | `CookMode` re-requests the wake lock on `visibilitychange`; logic in a small hook with a unit test using a mocked `navigator.wakeLock`. | T1 |
| 2 | **K1 · Structured recipe steps** (as in TODO.md) | `RecipeStep` type; `normalizeSteps()` with tests for string, object and mixed arrays; cookbook routes validate steps (text length, timer bounds); `RecipeForm` timer field; old recipes still render. | K0, T4 |
| 3 | **K2 · Cook mode timers** (as in TODO.md) | Pure reducer in `lib/cookTimers.ts` with tests (start/pause/resume/reset, several at once, `tick` marks done from `endsAt`, restore from storage); tray UI; sound + vibrate where available. | K1 |
| 4 | **K6 · Timer suggestions from step text** (if Q9 = a) | Pure `findDurations(text)` with tests for minutes/hours/ranges/no match; one-tap "start 10:00 timer" in cook mode. | K2 |
| 5 | **K3a · Recipe generation: schema + validator** | `GeneratedRecipe` type, JSON schema, `validateGeneratedRecipe()` with tests (bounds, NaN, unknown fields, allergy hits, calorie check). No LLM call yet. | K1 |
| 6 | **K3b · Recipe generation API** | `POST /api/recipes/generate`: loads the meal from the user's own plan, reuse-by-name, one retry, daily cap, saves with `source: "generated"`, sets `meal.recipeId`. Tests with the LLM provider mocked: 401, 400, valid, invalid-then-valid, invalid twice → 502, cap → 429. | K3a, L1, F5 |
| 7 | **K4 · "Cook this" from the calendar** (as in TODO.md) | Cook button on planned meals; loading state; opens `CookMode`; "Done" offers Mark as cooked. Verify-by-hand list in the PR. | K2, K3b, F3 |
| 8 | **K7 · Generated recipes in the cookbook** (per Q2) | Filter `All · Mine · Generated`, "Save to my cookbook" flips `source`; data-layer tests. Replaces F6. | K3b |

L1 (LLM provider abstraction) is already in TODO.md; K3b needs its `chat()` with a JSON-schema
option, which can be added there or in K3b.

## 12. Sources

All retrieved 2026-12-12 unless noted.

- [gem-so] Google, "Structured outputs", Gemini API docs:
  https://ai.google.dev/gemini-api/docs/structured-output?lang=node (cached copy dated
  2026-11-01). Says output is valid JSON but values need validation, and lists the unenforced
  keywords.
- [mdn-wl] MDN, "Screen Wake Lock API": https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API
  (cached copy dated 2026-12-11). Auto-release when hidden, re-acquire example, HTTPS only.
- [webdev-wl] web.dev, "The Screen Wake Lock API is now supported in all browsers" (2024-05-14):
  https://web.dev/blog/screen-wake-lock-supported-in-all-browsers
- [ciu-vib] Can I use, "Navigator API: vibrate": https://caniuse.com/mdn-api_navigator_vibrate.
  Safari on iOS: not supported (3.2 through 27.2).
- [webkit-push] WebKit blog, "Web Push for Web Apps on iOS and iPadOS":
  https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/. Home Screen web apps
  only; permission after a user gesture.
- Pricing: `docs/research/llm-alternatives.md` (R2), which links the official pricing pages
  (retrieved 2026-12-08/09).

[gem-so]: https://ai.google.dev/gemini-api/docs/structured-output?lang=node
[mdn-wl]: https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API
[webdev-wl]: https://web.dev/blog/screen-wake-lock-supported-in-all-browsers
[ciu-vib]: https://caniuse.com/mdn-api_navigator_vibrate
[webkit-push]: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
