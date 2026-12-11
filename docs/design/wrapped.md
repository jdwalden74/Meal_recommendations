# Design: "Wrapped" + general stats engine (W0)

_Written by the nightly task on 2026-12-11. Status: **draft for James's review**. Nothing here is
built yet; the TODO items W1–W7 stay `[needs-james]` until the questions in §8 are answered._

## 1. Summary

- Build a small **stats engine** in `lib/stats/` made of pluggable **data sources**. Each source
  loads one user's records for a date range and declares the stats it can compute from them.
- **"Wrapped"** is one way to show those stats: a set of swipeable story cards for any date range
  (a year, a month, "last 30 days"). The same engine can later feed a plain stats page or the
  meal chat.
- Compute **on demand** with plain TypeScript over a date-filtered Mongo read. At this app's size
  (one user, a few hundred meals a year) that is milliseconds of work. Precomputing is not worth
  it yet (§5).
- The main gap: **the app does not know what was eaten**, only what was planned. A plan can also be
  overwritten, so "you ate 412 meals" is not something we can say honestly today. §3 and Q1
  propose an "eaten" check-off.
- First sources: **meals** (from `mealPlans`) and **ratings** (from `mealRatings`). Cookbook,
  activity (A1) and workouts (G1) plug in later without changing the engine.
- Everything is per-user and private by default. Sharing (W7) exports an image of a card with no
  raw data in it.

## 2. Data that exists today

Read from `lib/interfaces.ts` and `lib/datalayer.ts` on `main` (2026-12-11). Every collection is
keyed by `userId` (the user's email).

| Collection | Interface | Fields a stat can use | Time field |
|---|---|---|---|
| `mealPlans` | `MealPlan` → `DayMeals[]` → `Meal[]` | per day: `date`, `status`; per meal: `name`, `type` (breakfast/lunch/dinner/snack), `time`, `nutrition` (calories, protein, carbs, fat, optional fiber, sodium), `ingredients?: string[]`, `rating?` | `days[].date` (ISO day); `createdAt` / `updatedAt` on the week doc |
| `mealRatings` | `MealRating` | `mealId`, `mealName`, `rating` 1–5, `nutrition` snapshot | `ratedAt` |
| `recipes` | `Recipe` | `title`, `ingredients[]` {name, amount, unit}, `servings`, `macros`, `tags[]`, `isFavorite`, `lastCooked?` | `createdAt`, `updatedAt`, `lastCooked` |
| `shoppingLists` | `ShoppingList` | `items[]` {name, amount, unit, checked, recipeId?} | `createdAt`, `updatedAt` |
| `chatHistory` | `ChatMessage` | `role`, `content`, `structuredOutput?` | `timestamp` |
| `userPreferences` | `UserPreferences` | `caloricTarget`, restrictions, cuisines | `updatedAt` (latest only, no history) |
| `users` | `User` | name, email | none |
| _(planned)_ `dailyActivity` | `DailyActivity` (A1) | `steps`, `activeCalories`, `workouts[]` | `date` |
| _(planned)_ workouts | G0 / G1 | sessions, sets (weight × reps) | session date |

### Gaps (facts from the code, with what they block)

1. **Planned ≠ eaten.** `DayMeals.status` is computed in `app/calendar/page.tsx` (~line 237) from
   how full the day is: all three main slots → `planned`, some → `in-progress`, none → `none`. It
   never means "eaten". Every nutrition total today is a *planned* total.
2. **Plans are overwritten in place.** `MealPlanData.upsertDay` and `updateMealPlanDays` replace
   `days`; there is no history. A dinner swapped on Tuesday leaves no trace. Plans for past weeks
   are kept, so "what the plan said at the end" is available.
3. **Meal ids are only as stable as the LLM makes them.** `Meal.id` is a string the LLM (or the
   edit modal) supplies; ratings join on `mealId`. "Most-repeated meal" should group by a
   normalised `name`, not `id`. _(Guess: ids from the LLM are probably unique per suggestion, so
   the same dish on two days likely has two ids. Not verified against real data.)_
4. **Meal ingredients are free text** (`string[]`), so "top ingredient" counts are fuzzy until B2
   adds `{name, amount, unit}`.
5. **No cuisine on a meal.** Cuisine exists only as a preference. A "top cuisine" stat would need
   the LLM to tag meals (small prompt change) or a guess from the name.
6. **Nothing in the UI sets `lastCooked`** (`PUT /api/cookbook/[id]` accepts it; F3 adds the button) and there is no cook count, so "recipes cooked"
   is not available yet.
7. **Preferences have no history**, so "calorie target over time" uses today's target for every day.
8. **Ratings are upserted**: re-rating a meal replaces the old rating and its `ratedAt`.
9. **Ratings carry no meal type** (`MealRating` has `mealId`, `mealName`, `rating`, `nutrition`,
   `ratedAt` only), so per-meal-type rating stats need a snapshot field (see W3).

## 3. Candidate stats per source

Marked **now** (data exists), **after X** (needs item X), or **eaten** (honest only with Q1's
check-off; until then it is shown as "planned").

**Meals (`mealPlans`)**
- Days planned, meals planned, longest streak of fully planned days. **now**
- Average daily calories / protein / carbs / fat vs. `caloricTarget`; days within ±10% of target. **now** (planned) / **eaten**
- Highest-protein day, biggest meal, lightest week. **now**
- Most repeated meal (by normalised name), number of distinct meals, "new meals tried". **now**
- Breakfast vs. lunch vs. dinner calorie split; snack count. **now**
- Top ingredients. **after B2** (fuzzy before)
- Top cuisines. **after a cuisine tag** (gap 5)
- Meals planned via chat vs. edited by hand. _Not possible: meals carry no origin field._

**Ratings (`mealRatings`)**
- Meals rated, average rating, distribution of stars. **now**
- Favourite meal (highest rated, ties broken by count), "hidden gem" (5★ rated once). **now**
- Average rating by meal type. **after W3** — `MealRating` has no meal type, and a join to `mealPlans`
  by `mealId` is unreliable (gap 3). W3 adds an optional `mealType` snapshot to new ratings; old
  ratings without it are left out of this stat.

**Cookbook (`recipes`, `shoppingLists`)**
- Recipes added, favourites, most common tags. **now**
- Recipes cooked, most cooked. **after F3** (plus a cook count, see W3)
- Shopping lists made, items checked. **now** (low interest; suggest skipping)

**Chat (`chatHistory`)** — messages sent, busiest day. **now**, but _suggest skipping_: it is a
"how much did you use the app" stat and the history is capped/cleared by the user.

**Activity (A1)** — total steps, best day, active-calorie total, workouts by type, "calories eaten
vs. burned" (only with **eaten**). **after A1/A3**

**Workouts (G1)** — sessions, total volume, PRs, most trained muscle group. **after G1**

## 4. Data-source interface (proposal)

Plain TypeScript, no new dependencies. Lives in `lib/stats/`.

```ts
// lib/stats/types.ts
export interface DateRange {
  from: string; // inclusive ISO day "YYYY-MM-DD"
  to: string;   // inclusive ISO day
}

export type StatValue =
  | { kind: "number"; value: number; unit?: string }          // 412 meals, 2150 kcal
  | { kind: "text"; value: string }                           // "Chicken tikka"
  | { kind: "ranking"; items: { label: string; value: number }[] }
  | { kind: "series"; points: { date: string; value: number }[] };

export interface Stat {
  id: string;              // "meals.avgCalories" — stable, used by cards and tests
  sourceId: string;        // "meals"
  title: string;           // "Average daily calories"
  value: StatValue;
  basis?: "planned" | "eaten"; // so the UI can say which one it is
  sampleSize: number;      // records it was computed from; UI hides stats with too little data
}

export interface StatsContext {
  userId: string;
  range: DateRange;
  caloricTarget?: number;  // read once by the engine, passed to every source
}

export interface StatsDataSource<TRecord> {
  id: string;                                   // "meals", "ratings", "recipes", "activity"
  label: string;
  /** Load this user's records in the range. Must filter by userId. */
  load(ctx: StatsContext): Promise<TRecord[]>;
  /** Pure: same records + context → same stats. This is what the tests cover. */
  compute(records: TRecord[], ctx: StatsContext): Stat[];
}
```

```ts
// lib/stats/registry.ts
const sources: StatsDataSource<unknown>[] = [];
export function registerSource<T>(s: StatsDataSource<T>) { /* reject duplicate ids */ }
export async function computeStats(ctx: StatsContext, only?: string[]): Promise<Stat[]> {
  // for each registered (or requested) source: load → compute; one failing source
  // is logged and skipped so it can't blank the whole Wrapped.
}
```

Why this shape:
- **`load` and `compute` are separate** so `compute` is a pure function with unit tests and no
  Mongo mocks; only `load` needs the mocked collection (the T4 pattern).
- **Sources own their queries**, so adding workouts later means one new file + one
  `registerSource` call. The engine never knows about collections.
- **`basis`** lets the same stat move from "planned" to "eaten" once Q1 lands without renaming it.
- **`sampleSize`** lets the UI drop silly cards ("your favourite meal, rated once").

Loading notes:
- Meals: `days` is an array inside a week doc, so the range filter is on `weekStartDate` (the
  weeks that overlap the range) and then on `days[].date` in TS. A Mongo `$unwind` on `days` /
  `days.meals` ([MongoDB $unwind docs][mongo-unwind]) would also work but isn't needed at this size.
- Ratings: `{ userId, ratedAt: { $gte, $lte } }`. Recipes: `createdAt` / `lastCooked` in range.
- The data layer gets one new read method per source (e.g. `MealPlanData.getPlansInRange`), each
  filtered by `userId`, tested like T4.

## 5. Compute strategy

**Recommendation: on demand, no cache, for now.**

- A year for one user is ≤ 53 week documents and a few hundred ratings. Loading and reducing that
  in Node is far below the 25 s request budget the LLM route already uses. _(Estimate, not
  measured: expect well under 1 s including the Atlas round trip.)_
- Precomputing (a nightly job writing a `stats` collection) adds a job, a schema and staleness for
  no visible gain. Revisit only if the app gets many users or Wrapped needs > 2 s.
- A middle step if needed later: cache the finished `Stat[]` per `(userId, range)` in memory or a
  `statsCache` collection with a short TTL, invalidated on plan/rating writes.
- API: `GET /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&sources=meals,ratings` → `Stat[]`. Same
  session check as the other routes, strict date validation, range capped (e.g. ≤ 366 days).

## 6. UI concept: story cards

- Route `/wrapped` (protected like `/dashboard`). Entry points: a dashboard card "Your year in
  meals" (in December, or any time from a range picker), and the profile page.
- Full-screen cards, one stat or a small group each, swiped left/right (tap right half = next,
  left half = back, like Instagram stories); progress bars along the top. The app already ships
  `motion` (Framer Motion) as a dependency, so transitions need no new package.
- Card order is a fixed **script** of stat ids (`lib/stats/wrappedScript.ts`), e.g.: intro (range,
  days planned) → calories vs. target → protein hero → most repeated meal → favourite rated meal →
  meal-type split → (later) steps/workouts → outro with a summary grid. Cards whose stat is missing
  or below its `sampleSize` floor are skipped, so a thin month still makes a short, sensible story.
- Every nutrition card shows a small "planned" or "eaten" label from `basis`.
- Desktop: the same cards in a centred phone-sized frame with arrow keys.
- Accessibility: respect `prefers-reduced-motion`, keyboard navigation, and every number also
  as text (no number only inside a chart).

## 7. Privacy

- Stats are computed per `userId` only; every `load` filters by `userId` and the tests assert it
  (same rule as T4).
- No comparisons with other users unless James decides otherwise (Q4). Even then, only
  anonymous aggregates with a minimum group size, never names.
- Share/export (W7) renders a **card image** client-side and hands it to the Web Share API
  ([MDN `navigator.share`][mdn-share]; needs HTTPS and a user tap, and `navigator.canShare({files})`
  must be checked first because support varies by browser) with a "Download PNG" fallback. The
  image contains only what is on the card: no email, no raw meal log, no link that exposes data.
- Health-adjacent data (weight-like numbers, activity) stays off shareable cards unless the user
  turns it on per card.

## 8. Questions for James

1. **Planned vs. eaten.** Today the app only knows what was planned. Options:
   (a) keep "planned" stats only and label them clearly;
   (b) add a one-tap **"Ate it"** check on each meal in the calendar (new `eaten?: boolean` and
   `eatenAt?` on `Meal`), defaulting to "not confirmed";
   (c) assume a past planned meal was eaten unless marked "skipped".
   **Recommendation: (b)** with (a)'s labels until enough meals are checked. (c) is less work for
   you but makes every number a guess.
2. **Date ranges.** (a) calendar year only, (b) presets (this year, last year, this month, last 30
   days), (c) presets + a custom from/to picker. **Recommendation: (c)**; the engine takes any
   range anyway, the picker is small.
3. **Fun vs. nutrition.** (a) mostly fun (streaks, favourites, "most repeated"), (b) mostly
   nutrition (targets, macros), (c) a mix with fun cards first and a nutrition section at the end.
   **Recommendation: (c).**
4. **Per-user only or comparisons?** (a) only your own data, (b) "you vs. your previous period",
   (c) vs. other users. **Recommendation: (a) + (b).** (c) needs other users and a privacy design;
   skip for now.
5. **Sharing/export.** (a) none, (b) share a card as an image, (c) a public link to a whole
   Wrapped. **Recommendation: (b)** (W7). (c) needs public, unauthenticated pages; not worth it yet.
6. **Which sources first.** (a) meals only; (b) meals + ratings; (c) everything that exists today.
   **Recommendation: (b)**, in this order: meals + ratings (W2/W3), then activity once
   A1–A3 are merged, then cookbook after F3, then workouts after G1. Chat and shopping lists: skip.
7. **Meal history.** Should the app keep a record when a planned meal is replaced (for
   "meals swapped" or "changed your mind" stats)? (a) no; (b) yes, a small change log per day.
   **Recommendation: (a)** for now; the
   end-of-week plan plus Q1's check-off is enough.
8. **Cuisine tag.** Add an optional `cuisine` to LLM-planned meals so "top cuisine" works?
   (a) no; (b) yes, as its own item; (c) yes, inside B2. **Recommendation: (c), fold it into B2** (which already changes the meal-action format)
   rather than a separate item.
9. **When does Wrapped appear?** (a) any time from a menu, (b) also a December banner on the
   dashboard. **Recommendation: (a) + (b).**

## 9. Proposed TODO items (ranked)

Replaces the current W1–W7 placeholder list in TODO.md if James agrees. All depend on James's
answers above.

| # | Code | Plain name | Done when | Depends on |
|---|---|---|---|---|
| 1 | W1 | Stats engine: types + registry | `lib/stats/types.ts` and `registry.ts` as in §4; tests: registering, duplicate ids rejected, one failing source skipped, `only` filter | T1 |
| 2 | W2 | Meals stats source | `MealPlanData.getPlansInRange` (userId-filtered, mocked-Mongo test) + `compute` for the "now" meal stats in §3 with unit tests on a fixture week, incl. empty range and missing optional macros | W1, T4 |
| 3 | W3 | Ratings stats source | `MealRatingData.getRatingsInRange` + rating stats (count, average, distribution, favourite) with unit tests; optional `mealType` snapshot saved on new ratings (interface, `/api/ratings` validation, `StarRating` caller) and an average-by-type stat that skips ratings without it | W1, T4 |
| 4 | W8 | "Ate it" check-off (if Q1 = b) | `eaten`/`eatenAt` on `Meal`, validators updated (T2 module), calendar toggle persisted; meals source reports `basis: "eaten"` stats when ≥ 1 meal is checked; tests | W2, T5 |
| 5 | W5 | Stats API for any date range | `GET /api/stats` with session check, strict dates, ≤ 366-day cap, `sources` filter; route tests for 401/400/200 | W2, T5 |
| 6 | W6 | Wrapped UI (story cards) | `/wrapped` page, card script, skip rules, range picker (Q2), reduced-motion; unit test for the script/skip logic; "verify by hand" list | W5 |
| 7 | W9 | Activity stats source | steps / active calories / workouts stats from `ActivityData.getRange` | W1, A1 |
| 8 | W3b | Cookbook stats source | recipes added, favourites, tags; cooked counts once F3 exists | W1, F3 |
| 9 | W7 | Share a card as an image | client-side card → PNG, `navigator.canShare`/`share` with download fallback; no personal data beyond the card | W6 |
| 10 | W4 | Workouts stats source | sessions, volume, PRs | W1, G1 |

## Sources

- [mdn-share]: MDN Web Docs, "Navigator: share() method" — https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share (accessed 2026-12-11)
- [mongo-unwind]: MongoDB Manual, "$unwind (aggregation stage)" — https://www.mongodb.com/docs/manual/reference/operator/aggregation/unwind/ (accessed 2026-12-11)
- Codebase facts (§2) are from `lib/interfaces.ts`, `lib/datalayer.ts` and `app/calendar/page.tsx`
  on `main` at `dc92286` (2026-12-11).

[mdn-share]: https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share
[mongo-unwind]: https://www.mongodb.com/docs/manual/reference/operator/aggregation/unwind/

---

## Decisions (James, 2026-12-11)

1. **Planned vs. eaten: (c).** A past planned meal counts as eaten unless it's marked **skipped**.
   So the check-off item becomes "Mark a planned meal as skipped" rather than "Ate it".
2. **Date ranges: (c) for now.** Presets plus a custom from/to picker.
3. **Fun vs. nutrition: (c).** Fun cards first, then a nutrition section.
4. **Comparisons: (b).** Your own data plus "you vs. your previous period". No other users.
5. **Sharing: (b).** Share a single card as an image. No public links.
6. **Sources first: (b).** Meals and ratings first, then activity, cookbook and workouts as each exists.
7. **Meal swap history: (a).** No.
8. **Cuisine tag: (c).** Added to the structured-ingredients change in the meal chat.
9. **When it appears: (a) + (b).** Any time from a menu, plus a December dashboard banner.
