# Simplification audit of the large UI files (S5)

_Written by the nightly task on 2026-12-18. Status: **draft for James's review**. Report only: no
code was changed. James turns the refactors he wants into S6+ items._

## 1. Summary

- **Biggest win: one small client-side meal-plan module.** The same four pieces of logic are copied
  across `ChatBox.tsx`, `app/calendar/page.tsx` and `app/dashboard/page.tsx`: the day-status rule
  (3 copies), "load a week and turn its ISO dates into `Date`s" (3 copies, each with `any`),
  `persistWeek` (2 identical copies) and "empty 7-day week" (2 copies). Moving them to
  `lib/` with unit tests removes about **90 lines** and gives "Mark a planned meal as skipped (W8)"
  one place to change the status rule instead of three.
- **`ChatBox.tsx` (692 lines) is the worst file.** About 250 lines are pure logic (parsing,
  batching, summaries, date guessing) living in a component file with no tests. Moving them to
  `lib/chatMealActions.ts` and deduplicating the two "group by week → GET → edit days → PATCH"
  loops would take the component to about **330 lines** _(estimate)_ and put the logic under the
  coverage ratchet.
- **Profile and onboarding each define the same `TagInput`** (~60 lines each, near-identical) and
  the same default preferences (`caloricTarget: 2000` appears in 4 places). One shared component
  and one constant save about **70 lines**.
- **Dashboard:** four copy-pasted average-macro calculations, a second `persistWeek`, and
  `router` used in an effect before the line that declares it. About **60 lines** saved.
- **`ml/main.py` (254 lines) is already small and tested (91% ML coverage).** Only cosmetic items:
  magic vector indices, an inline import, `print` instead of logging. Low value; ranked last.
- **Risk is the UI test gap, not the refactors.** Vitest runs in the `node` environment with no
  React testing library, and coverage only measures `lib/` and `app/api/`. So the recommended
  approach is: **move logic out of components into `lib/` with tests first, then thin the
  components**, and list exact click-throughs for each UI change.
- **Five behaviour oddities found** (§4). They are not refactors, so they are listed as questions,
  not changed in any proposed "no behaviour change" item.
- **Total estimated saving:** about 330 lines across the six files _(estimate)_, plus about 250
  lines moved from components into tested `lib/` modules.

## 2. What exists today

| File | Lines | Tests | Main concerns |
|---|---|---|---|
| `components/calendar/ChatBox.tsx` | 692 | none | pure logic inside the component; two copies of the week-batch apply loop; redefines `LlmAction` types; 6 copies of "replace the last message" |
| `app/dashboard/page.tsx` | 545 | none | copy of `persistWeek`; 4 copy-pasted averages; week loader with `any`; onboarding guard copy |
| `app/calendar/page.tsx` | 475 | none | copy of `persistWeek`; 2 week/month loaders with `any`; status rule copy; duplicated view-toggle buttons; `ChatBox` rendered in two branches |
| `app/profile/page.tsx` | 352 | none | `TagInput` copy; default preferences copy; 4 near-identical tag cards |
| `app/onboarding/page.tsx` | 345 | none | `TagInput` copy; default preferences copied again in `handleSkip`; 6 separate `useState`s for one form |
| `ml/main.py` | 254 | `ml/tests/test_main.py` | magic indices in `build_query_vector`; inline import; `print` logging |

Relevant existing code: `lib/llmActions.ts` (`isValidLlmAction`, server-side), `lib/validation.ts`,
`lib/interfaces.ts` (`DayMeals.date` is an ISO **string**) and `components/calendar/types.ts`
(`DayMeals.date` is a **`Date`**; the UI copy of the types, flagged as uncertain in S1).

## 3. Findings by file

### 3.1 `components/calendar/ChatBox.tsx` (692 lines)

**Duplicated logic**

| What | Where | Note |
|---|---|---|
| `SetMealAction` / `ClearMealAction` / `MealAction` types | lines 13–35 | Redefine `LlmMealAction` / `LlmClearAction` from `lib/interfaces.ts` (the comment even says so). Import instead: −22 lines. |
| `<meal_action>` regex | lines 40, 53, 224 (and `lib/llmActions.ts`) | Three copies in this file plus one on the server. One exported constant. |
| Leading `[YYYY-MM-DD]` strip regex | lines 54, 368 | Same regex twice. |
| Client-side "is this action usable" check | lines 103–112 | A weaker hand-written version of `isValidLlmAction` (`lib/llmActions.ts`), which imports only types and could run in the browser. See Q3: reusing it is a small behaviour change. |
| "Group actions by week → GET week → build `dayMap` → edit → PATCH each touched day" | `applyAllMealActions` (68–169) and `handleApplyOverwrites` (471–524) | ~45 lines repeated. One `applyToWeeks(groups, editDay)` helper with the edit passed in. |
| Day-status rule (`breakfast`+`lunch`+`dinner` → `planned`, else `in-progress`/`none`) | lines 138–144, 501–507 | Also in `app/calendar/page.tsx` 236–242. One `computeDayStatus(meals)`. |
| `setMessages(prev => prev.map((m, i) => i === prev.length - 1 ? … : m))` | 6 times in `handleSend` | One `replaceLastMessage(content, pending?)` helper: −30 lines. |

**State that could be derived:** none significant. `isLoadingHistory`, `isStreaming` and
`pendingOverwrites` are genuine state. `conversationContext` is a ref holding one field; a plain
`useRef<string | null>` is simpler.

**Pieces that could be their own module/component**

- `lib/chatMealActions.ts` (pure, tested): `parseAllMealActions`, `stripMealActions`,
  `buildActionSummary`, `extractActiveDateFromResponse`, `resolveNearestDayOfMonth`, plus the
  in-memory part of applying actions to a `dayMap` (everything except `fetch`). These are ~200 lines
  that the coverage ratchet can then hold.
- `OverwriteApprovalCard` component (lines 622–659).
- `ChatMessage` bubble component (lines 579–618).
- Optionally a `useChatHistory()` hook for the load-and-clear-once-per-page-load effect.

**Estimated saving:** ~110 lines removed by deduplication; ~250 lines moved to `lib/` + two small
components. Component ends near 330 lines _(estimate)_.

**Risk: medium.** Streaming display, the overwrite flow and the progress text are only checked by
hand today. Mitigation: move pure functions with tests first (low risk), then the fetch loop, then
the JSX split.

### 3.2 `app/dashboard/page.tsx` (545 lines)

**Duplicated logic**

| What | Where | Note |
|---|---|---|
| `persistWeek` (PUT, fall back to POST on 404) | 184–212 | Byte-for-byte the same as `app/calendar/page.tsx` 38–69 except the week argument. |
| Empty 7-day week | `emptyFullWeek` 117–123 | Same as calendar's `emptyWeekDays` 106–112. |
| Week loader: `GET /api/meal-plan?week=` → map `any` days to `Date`s → overlay on empty week | 155–182 | Same idea as calendar 122–188 (twice there). |
| Onboarding guard (`GET /api/preferences`, 404 → `/onboarding`) | 134–152 | Same as calendar 79–87. A `useOnboardingGuard()` hook (dashboard also reads `caloricTarget` from the response). |
| Four averages (`avgCalories`, `avgProtein`, `avgCarbs`, `avgFat`) | 244–259 | One `weeklyAverages(meals)` returning all four: −12 lines, and testable. |
| Macro targets (`* 0.25 / 4`, `* 0.45 / 4`, `* 0.30 / 9`) | 479–481 | Magic numbers inline in JSX; named constants or a `macroTargets(calories)` helper. |

**Readability:** `router` is used inside the first `useEffect` (line 140) but declared at line 296.
It works (effects run after render) but reads like a bug. `seen.add(f.name)` used as a truthy filter
(line 290) is clever rather than clear. `localStorage.setItem` (line 278) has no try/catch.

**Pieces that could be their own module/component:** `buildGroceryList` and the averages to
`lib/` (the planned "Weekly grocery basket builder (B1)" may reuse the list logic); `StatCard`,
`MacroBar`, `WeekTable` and `GroceryChecklist` into `components/dashboard/`.

**Estimated saving:** ~60 lines. **Risk: low** once the shared helpers exist and are tested.

### 3.3 `app/calendar/page.tsx` (475 lines)

**Duplicated logic:** `persistWeek` (see 3.2); day-status rule in `handleMealSave` (236–242);
month and week loaders each map `any` days to `Date`s (145–153, 176–180); the Month and Week toggle
buttons are the same JSX twice (319–340); `<ChatBox …/>` appears in both layout branches (436, 442)
with identical props; `setSelectedMeal(meal); setIsDetailOpen(true)` inline twice (419, 431).

**State that could be derived:** `isDetailOpen` is always `selectedMeal !== null`, and
`isEditOpen` is always `editMeal !== null` (every place that sets one sets the other). Dropping the
two booleans removes ~8 lines and a class of "open with no meal" states. `calendarData` and
`weekData` hold overlapping copies of the same days and `handleMealSave` updates both; one
`Map<isoDate, DayMeals>` keyed by date would remove that double bookkeeping _(bigger change, medium
risk)_.

**Other:** `emptyMonthDays` / `emptyWeekDays` are defined inside the component, which is why the
effects need `eslint-disable` comments (4 in this file). Moving them to module scope (or the shared
module) removes the reason for most of those. The `targetDate` IIFE in `handleMealSave` (224–229)
reads better as a named helper `findDayOfMeal`.

**Pieces that could be their own component:** `ViewToggle`, `CalendarControls`, `StatusLegend`.

**Estimated saving:** ~70 lines (without the `Map` change). **Risk: low to medium.** The week and
month loaders are the riskiest part to touch; the derived-boolean change is low risk.

### 3.4 `app/profile/page.tsx` (352 lines)

**Duplicated logic:** `TagInput` (15–80) is the onboarding copy with only class names differing.
`EMPTY` defaults (84–92) repeat onboarding's defaults and `2000` appears again at line 121. The four
tag cards (219–281) are the same `Card` → `CardHeader` → `TagInput` shape with different text; a
small `TAG_FIELDS` table mapped to one card removes ~45 lines.

**State that could be derived:** `firstName` / `lastName` split is fine; nothing else.

**Pieces:** shared `components/ui/TagInput.tsx`; shared `DEFAULT_PREFERENCES` in `lib/` used by
profile, onboarding and the API defaults.

**Estimated saving:** ~110 lines (with the shared TagInput counted here). **Risk: low.**

### 3.5 `app/onboarding/page.tsx` (345 lines)

**Duplicated logic:** `TagInput` copy (13–73); the default payload in `handleSkip` (145–151)
repeats the defaults; `handleFinish` and `handleSkip` both build a payload and PUT it.

**State that could be derived / grouped:** six `useState`s for one form (107–112) could be one
`prefs` object as on the profile page, so both pages share a shape and one `savePreferences(prefs)`
helper.

**Estimated saving:** ~75 lines. **Risk: low.**

### 3.6 `ml/main.py` (254 lines)

Already tested and small. Optional tidy-ups only:

- `build_query_vector` writes `profile[0..3]` and `base[0]` by magic index. Use
  `FEATURE_COLS.index("protein_g")` etc. or a dict.
- `from fastapi.responses import JSONResponse` is imported inside `health()`; move to the top.
- `print(...)` in `lifespan`; use `logging`.
- The scaled-matrix build in `lifespan` (98–105) could be a `build_scaled_matrix(food_index,
  scaler)` function so it's testable without the lifespan.
- `CAT_COLS` is a hand-written list of 18 categories while `ml/train.py` derives them from the data
  (`category_columns`). If the USDA data gains a category, the service silently breaks. Saving the
  column list into `scaler.pkl`'s sibling artifact would fix it, but that changes the artifacts
  (retrain needed), so it's a behaviour change: see Q5.

**Estimated saving:** ~5 lines. **Risk: low.**

## 4. Behaviour oddities found (not refactors)

These would change what users see, so they are **not** part of any "no behaviour change" item.

1. **Weekly averages divide by 7 even when only some days are planned** (dashboard 246–258), so a
   2-day plan shows a very low "Avg daily calories".
2. **The chat's `clear_meal` actions apply without confirmation**, while `set_meal` overwrites ask
   first (ChatBox 100–148).
3. **The client and server disagree on what a valid action is.** The server counts actions with
   `isValidLlmAction`; the client accepts any parseable JSON with a name and calories. The
   "N of M actions received" warning compares these two different counts.
4. **Onboarding "Skip setup" ignores a failed save** and goes to the dashboard anyway, which then
   redirects back to onboarding on the 404.
5. **The calendar week view's "Save plan" button re-PUTs the whole week** even though every edit
   is already saved per day by `persistDay`. It may be redundant.

## 5. Questions for James

1. **UI tests: add React component testing?** (a) Add `jsdom` + `@testing-library/react` as dev
   dependencies so components can be tested; (b) keep tests on `lib/` only and verify components by
   hand. **Recommendation: (b) for now.** Moving logic into `lib/` covers most of the risk with no
   new dependencies; revisit when cook mode (K2) or workout logging (G4a) needs component tests.
2. **Weekly averages (§4.1):** (a) keep dividing by 7; (b) divide by days that have meals.
   **Recommendation: (b)**, a one-line change in its own small item.
3. **Client action validation (§4.3):** (a) make ChatBox use `isValidLlmAction` so client and server
   agree; (b) leave as is. **Recommendation: (a)**, done as its own item after the ChatBox logic move,
   since malformed actions would then be dropped on the client too.
4. **Chat clears (§4.2):** (a) also confirm `clear_meal`; (b) keep auto-applying.
   **Recommendation: (a)**, it's the same approval card with a different label.
5. **ML category list:** (a) save the training column list as an artifact and load it in
   `main.py`; (b) keep the hand-written `CAT_COLS`. **Recommendation: (b) for now**; low risk while
   the USDA data is fixed, and (a) needs a retrain.
6. **"Save plan" button (§4.5):** (a) remove it from the calendar week view; (b) keep it.
   **Recommendation: (b) until "Calendar page tidy-up (S6f)" lands**, because that refactor makes it easy to confirm whether it's
   ever needed.

**Stated defaults (override if you disagree):** the shared module goes in `lib/mealPlanClient.ts`
(fetch helpers) and `lib/dayStatus.ts` (pure); `TagInput` goes in `components/ui/`; onboarding and
skip-failure handling (§4.4) stays as it is until a separate item; no new dependencies.

## 6. Proposed TODO items (ranked)

All are **no behaviour change** unless marked, follow the Phase 2 rules (tests first for anything
moved into `lib/`, coverage must not drop, line-count delta in the PR, "Please verify by hand" list).

| # | Code | Plain name | Done when | Depends on |
|---|---|---|---|---|
| 1 | S6a | Shared day-status + week helpers | `computeDayStatus`, `emptyWeek`, `parseWeekDays` (ISO → `Date`, typed, no `any`) and `persistWeek` / `persistDay` live in `lib/`, have table tests (status for 0–4 meal types incl. snack; PUT→POST fallback; non-OK logging), and calendar, dashboard and ChatBox use them; the 3 status copies and 2 `persistWeek` copies are gone. | S5 |
| 2 | S6b | Move ChatBox logic into `lib/chatMealActions.ts` | Parsing, stripping, summary, active-date extraction and in-memory action application are pure functions in `lib/` with tests (multi-week batches, overwrite detection, clear, summaries for 1/2/3+ days, each date format); the two week-batch loops share one helper; types come from `lib/interfaces.ts`; ChatBox under ~400 lines. | S6a |
| 3 | S6c | Shared TagInput + default preferences | One `components/ui/TagInput.tsx`; one `DEFAULT_PREFERENCES` in `lib/` used by profile, onboarding and `handleSkip`; profile tag cards driven by a table; test that the defaults match what the preferences route accepts. | S5 |
| 4 | S6d | Split ChatBox UI pieces | `ChatMessage` and `OverwriteApprovalCard` components and a `replaceLastMessage` helper; ChatBox under ~300 lines; verify-by-hand list covers streaming, progress text, overwrite approve/keep, clear. | S6b |
| 5 | S6e | Dashboard tidy-up | `weeklyAverages` and `macroTargets` in `lib/` with tests (same numbers as today, including ÷7); `useOnboardingGuard` hook shared with calendar; `router` declared before use; `StatCard`/`MacroBar` moved out of the page. | S6a |
| 6 | S6f | Calendar page tidy-up | `isDetailOpen`/`isEditOpen` derived from the selected meal; `ViewToggle` component; empty-day helpers at module scope with the `eslint-disable` comments they needed removed; one `ChatBox` element. | S6a |
| 7 | S7 | Weekly averages over planned days _(behaviour change, Q2)_ | Averages divide by days with meals; tests updated; PR lists the change. | S6e, Q2 answered |
| 8 | S8 | Client uses the server's action validator _(behaviour change, Q3)_ | ChatBox filters with `isValidLlmAction`; tests show a malformed action is dropped client-side and the warning counts now agree. | S6b, Q3 answered |
| 9 | S9 | `ml/main.py` tidy-up | Named feature indices, top-level import, `logging`, `build_scaled_matrix` with a test; existing pytest passes unchanged. | S5 |

## 7. Method and limits

- Every line number above is from `main` at the time of writing (after S4, PR #50).
- Line savings are _(estimates)_ from counting the duplicated blocks; real numbers will be in each
  item's PR via `git diff --shortstat main`.
- No external sources were used; this audit is based only on the repository code.
