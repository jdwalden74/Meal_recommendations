# Design: leftover-aware meal planning (O0)

_Written by the nightly task on 2026-12-13. Status: **draft for James's review**. Nothing here is
built yet. "Leftover-aware planning" (B2b) stays `[needs-james]` until the questions in §8 are
answered._

## 1. Summary

- **Goal (James, 2026-12-07):** plan the week so ingredients overlap and you're not left with half a
  bunch of cilantro or 3 of 6 tortillas.
- **Recommendation: a deterministic scorer in TypeScript, with the LLM and the cookbook only
  proposing candidate meals.** LLMs are bad at the arithmetic this needs (summing amounts across 21
  meals, rounding up to packages), so the LLM never decides whether a week is "better"; a pure,
  unit-tested function does.
- **The scorer** takes the week's structured ingredients (from B2), merges them with the B1 basket
  builder, rounds each **perishable** ingredient up to whole packages and reports what's left over:
  `cilantro: need 0.25 bunch, buy 1, 0.75 bunch left over`. The week's **waste score** is the sum of
  those unused package fractions. Pantry staples (B8) and long-life items never count.
- **Package sizes come from a small hand-curated table in the repo** (~100 common perishables:
  `{ingredient, packageAmount, unit, shelfLifeDays, freezable}`). Neither free food database has
  what we need cleanly: USDA FoodData Central's branded-food table has serving sizes but **no
  package-size field**, and Open Food Facts has package sizes per barcode but under a share-alike
  licence (ODbL) and with no "typical size for cilantro" (§4.2).
- **UX: suggestions, never silent swaps.** A "Leftovers this week" card lists expected leftovers;
  a **"Use them up"** button offers up to 3 swaps that each lower waste while keeping the day within
  your calorie target and never breaking allergies or restrictions. You tap to accept.
- **Swap candidates come from two places:** your cookbook recipes first (already structured, free,
  instant, searched deterministically), then the meal chat ("plan something that uses 0.75 bunch
  cilantro and 3 tortillas"), whose answer is re-scored before it's offered.
- **The ML service is not the right place.** It recommends single USDA foods by nutrient
  similarity (`ml/main.py`); it has no notion of meals, packages or a week.
- **Cost:** $0 for the scorer and cookbook swaps. A chat-based "use them up" request is one normal
  chat call, the same cost as any chat message today.
- **8 questions for James** in §8; 6 proposed items in §9, which would replace B2b.

## 2. What exists today

| Piece | Where | Today | Gap for this feature |
|---|---|---|---|
| Planned meal | `Meal` in `lib/interfaces.ts` | `ingredients?: string[]` (free text, no amounts), `nutrition`, `type` | Needs `{name, amount, unit}[]`. **B2** adds this (ready, depends on T3 which is merged). |
| Week plan | `MealPlan` / `MealPlanData` in `lib/datalayer.ts` | 7 `DayMeals` keyed by `weekStartDate` | Fine as the unit of scoring. |
| Cookbook | `Recipe` / `RecipeData` | Structured `ingredients`, `servings`, per-serving `macros` | Good swap candidates. Scaling by servings needed (K0 decision: `defaultServings`, default 1). |
| Basket builder | **B1** (not built) | Planned as a pure `buildBasket(mealPlan, recipes, pantry)` in `lib/grocery/` with a unit table | The scorer reuses its merging and unit conversion rather than duplicating them. |
| Pantry staples | **B8** (not built) | Per-user "always have" list | Pantry items are excluded from waste. |
| Preferences | `UserPreferences` | allergies, restrictions, disliked ingredients, `caloricTarget`, `budgetPerWeek?` | Used as hard filters / soft limits on swaps. |
| Meal chat prompt | `buildSystemPrompt` in `app/api/llm/route.ts` | Preferences, current plan, ML ingredient suggestions | No leftover information. |
| ML service | `ml/main.py` | k-NN over USDA foods by nutrients and category | Single foods only; not a fit (§5). |
| Package sizes | — | Nothing | Needs a new data source (§4). |

## 3. Decisions already made that this design follows

- **Grocery (James, 2026-12-07):** structured ingredients from the chat (B2); Instacart default,
  plain list fallback; this feature was named there as the reason for structured ingredients.
- **Recipes (James, 2026-12-12):** recipes on request only; `defaultServings` preference, default 1.
  Cooking one serving of a 4-serving recipe is a main source of partial packages, so the scorer
  works on **scaled** amounts.
- **R2 (James, 2026-12-11):** any LLM use goes through the L1 provider interface; no new SDK.

## 4. Data

### 4.1 What the scorer needs

| Data | Source | Notes |
|---|---|---|
| Ingredient amounts per meal | B2 (`Meal.ingredients` structured) or the linked cookbook recipe scaled to servings | Old meals with string ingredients are **skipped and listed** ("3 meals have no amounts"), never guessed. |
| Canonical ingredient name | Small normaliser: lowercase, trim, singularise, alias map (`"coriander" → "cilantro"`, `"scallion" → "green onion"`) | Shared with B1 so the basket and the scorer agree. |
| Unit conversion | B1's unit table (volume, weight, count) | Count ↔ weight only via the package table (`1 bunch cilantro ≈ 30 g`) _(estimate)_. |
| Package size, shelf life, freezable | New table `lib/grocery/packageSizes.ts` (§4.2) | Ingredients not in the table are reported as "unknown size" and not scored. |
| Pantry staples | B8 | Excluded. |

### 4.2 Where package sizes could come from

| Option | How | Pros | Cons |
|---|---|---|---|
| **(a) Hand-curated table in the repo** | ~100 rows for common perishables: herbs, leafy greens, tortillas, buns, dairy, fresh meat, fish, opened canned goods (coconut milk, tomato paste) | Free, offline, testable, easy to review; covers the cases that actually go to waste | Sizes are typical US sizes, not your store's _(estimate)_; needs occasional additions |
| (b) Open Food Facts | `product_quantity` + `product_quantity_unit` per barcode, normalised to g/ml ([OFF product schema](https://openfoodfacts.github.io/documentation/docs/Product-Opener/schemas/schemas/product/), retrieved 2026-12-13) | Real products, real sizes | Per barcode, not per ingredient; produce like cilantro has no barcode; data is **ODbL** ([OFF licence page](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/), retrieved 2026-12-13), so a derived database we keep may have to be shared alike; a network call |
| (c) USDA FoodData Central | Branded foods table | Public, large | The `branded_food` table has `serving_size` and `household_serving_fulltext` but **no package-size field**; the only label weight is in `market_acquisition`, which covers lab-sampled foods ([FDC data dictionary](https://fdc.nal.usda.gov/portal-data/external/dataDictionary), retrieved 2026-12-13) |
| (d) Learn from the store | Read sizes back from Instacart products | Your store's real sizes | The Instacart shopping-list link we plan to use (B3) hands the list to Instacart; we don't get product sizes back **(unverified)**; needs the account |
| (e) Ask the LLM | "How big is a bunch of cilantro?" | No table to maintain | Non-deterministic, untestable, costs a call |

**Recommendation: (a)**, with per-user overrides later (item O6) so you can say "my store sells
cilantro in 2-bunch packs". Revisit (b) only if the table proves too small.

Example rows _(estimates)_:

| Ingredient | Package | Shelf life once bought | Freezable |
|---|---|---|---|
| cilantro | 1 bunch (≈ 30 g) | 7 days | no |
| flour tortilla | 10 count | 7 days (opened) | yes |
| baby spinach | 142 g (5 oz) | 5 days | no |
| sour cream | 454 g (16 oz) | 10 days (opened) | no |
| chicken thigh | 680 g (1.5 lb) | 2 days | yes |
| coconut milk | 400 ml can | 4 days (opened) | yes |

## 5. Scoring a week

### 5.1 The scorer

```
scoreWeek(plan, recipes, pantry, packageTable) →
  { leftovers: {ingredient, need, unit, packagesToBuy, leftoverFraction}[],
    wasteScore, sharedIngredients, unscoredMeals }
```

1. Collect each meal's ingredients (scaled to servings), merge them with B1.
2. Drop pantry items and anything not perishable (no table row, or shelf life over 14 days).
3. For each remaining ingredient: `packages = ceil(need / packageAmount)`,
   `leftoverFraction = packages − need / packageAmount`.
4. Ignore leftovers that are freezable (default; Question 5) and tiny ones (< 10 % of a package),
   so "a few grams of chicken" doesn't nag.
5. `wasteScore = Σ leftoverFraction` (in "packages wasted"). `sharedIngredients` = perishables used
   by 2+ meals, shown as a positive ("cilantro used 3 times").

It's a pure function: no database, no network, table-driven tests.

**Why package fractions and not dollars:** we have no prices (Instacart doesn't return them to us,
and `budgetPerWeek` is a single number). Half a bunch of cilantro and half a pack of tortillas both
count 0.5. Question 4 asks whether to weight by rough price later.

### 5.2 What a swap must keep

A suggested swap replaces one planned meal with a candidate. It is offered only if all of these hold:

| Rule | Kind |
|---|---|
| No allergen, restricted or disliked ingredient | hard (same lists the chat prompt already uses) |
| Same meal slot (breakfast stays breakfast) | hard |
| Day's calories stay within ±10 % of `caloricTarget`, or no further from it than before | hard _(stated default)_ |
| Waste score drops by at least 0.25 package | hard _(stated default)_ |
| Cook time ≤ `maxCookTimeMinutes` when both are known | soft |
| Prefer higher-rated and favourite recipes | tie-break |

### 5.3 Where it runs

| Option | How | Pros | Cons |
|---|---|---|---|
| (a) LLM prompt only | Tell the chat "minimise leftovers" | Tiny change | LLMs don't reliably sum amounts or round to packages; can't verify or test; no way to show "0.75 bunch left" |
| **(b) Deterministic scorer + candidate generators** | Scorer in `lib/grocery/`; candidates from cookbook (local search) and from the chat; every candidate re-scored | Testable, explainable, cheap; LLM adds variety without being trusted with maths | Two pieces instead of one |
| (c) Full optimiser (integer programming over all meals) | Choose 21 meals at once | Optimal in theory | Needs a large structured candidate pool we don't have; new dependency; hard to explain; overkill for one household |
| (d) ML service | Extend `ml/main.py` | Python tooling | Service models single USDA foods by nutrients, not meals or packages; extra network hop |

**Recommendation: (b).** Cookbook search is a simple greedy loop: for the ingredient with the
biggest leftover, find recipes that use it, score the week with each as a swap, keep the best 3 that
pass §5.2. With a few dozen recipes this is milliseconds.

## 6. UX

| Option | How | Pros | Cons |
|---|---|---|---|
| **(a) "Leftovers this week" card + "Use them up" suggestions** | Card on the calendar week and on the basket review page (B4): "You'll have 0.75 bunch cilantro and 3 tortillas left". Button shows up to 3 swaps with what each saves; tap to accept (uses the existing `set_meal` path) | You stay in control; easy to understand | One extra tap |
| (b) Automatic swaps | Rewrites the plan before the Sunday basket | Zero effort | Surprising; could replace a meal you chose on purpose |
| (c) Only inside the chat | Leftovers added to the chat prompt; you ask the chat | Small | Invisible unless you ask |

**Recommendation: (a), plus the leftover list in the chat prompt** (O5) so meals the chat suggests
already lean towards what's left. Swaps only touch meals from today onwards, never past days
_(stated default)_.

## 7. Stated defaults (override any of these)

- Week = the `MealPlan` week (Mon–Sun). Leftovers don't carry over to next week in the first
  version (Question 6).
- Perishable = shelf life ≤ 14 days in the table.
- Leftovers under 10 % of a package are ignored.
- Meals without structured ingredients are listed as "not scored", never guessed.
- Swaps: at most 3 suggestions, each must save ≥ 0.25 package, never break allergies, restrictions
  or the ±10 % daily calorie band.
- Ingredient names are normalised by one shared function used by both the basket and the scorer.

## 8. Questions for James

1. **How should swaps happen?**
   (a) suggestions you tap to accept · (b) automatic before the Sunday basket · (c) chat only.
   **Recommendation: (a)**, it never changes a meal you picked without asking.
2. **Where do swap candidates come from?**
   (a) cookbook only · (b) chat only · (c) cookbook first, then the chat if the cookbook has nothing.
   **Recommendation: (c)**, cookbook swaps are free, instant and already recipes you like.
3. **Package sizes:**
   (a) hand-curated table · (b) Open Food Facts lookups · (c) table now, your own overrides later.
   **Recommendation: (c)**, free and testable now; overrides fix "my store sells it differently".
4. **How to weigh waste:**
   (a) every package fraction counts the same · (b) weight by a rough price per package in the table.
   **Recommendation: (a)** for now; prices are guesses and a wasted half-steak vs half-bunch of
   herbs can be added later.
5. **Freezable leftovers** (meat, tortillas, bread):
   (a) don't count as waste · (b) count half · (c) count fully.
   **Recommendation: (a)**, they don't go in the bin if you freeze them; the card can still mention
   "freeze the rest".
6. **Carry leftovers into next week?**
   (a) no, each week scored alone · (b) yes, items still within shelf life are offered first next week.
   **Recommendation: (a) first**, then (b) as a follow-up; (b) needs knowing what you actually
   cooked (planned vs eaten, the gap found in the Wrapped design).
7. **How far can a swap move your macros?**
   (a) day stays within ±10 % of the calorie target · (b) ±5 % · (c) protein must also stay within ±10 %.
   **Recommendation: (a)**, protein too strict leaves almost no swaps.
8. **Cooked leftovers** (cook 2 servings tonight, eat the second for tomorrow's lunch): in scope?
   (a) no, separate later item · (b) yes, part of this.
   **Recommendation: (a)**; it's a different feature (planning repeats on purpose) and depends on
   servings (K8).

## 9. Proposed TODO items (ranked)

These would replace "Leftover-aware planning" (B2b).

| # | Code | Plain name | Done when | Depends on |
|---|---|---|---|---|
| 1 | O1 | Package-size table | `lib/grocery/packageSizes.ts` with ~100 perishables (`packageAmount`, `unit`, `shelfLifeDays`, `freezable`) and `findPackage(name)` using B1's name normaliser; tests cover lookup, aliases, unknowns | B1 |
| 2 | O2 | Week leftover scorer | Pure `scoreWeek()` in `lib/grocery/` as §5.1; table tests: shared ingredient no waste, one cilantro bunch for one meal, pantry and freezable excluded, unstructured meals listed, servings scaling | O1, B2 |
| 3 | O3 | Leftovers card | Calendar week and basket review show expected leftovers and shared ingredients from O2; component tests with a mocked plan; empty state when nothing is left over | O2, B4 |
| 4 | O4 | Cookbook swap suggestions | `suggestSwaps()` returns ≤ 3 cookbook swaps that pass §5.2; "Use them up" button; accepting calls the existing meal-plan update; tests prove allergens and calorie band are never broken | O2, O3 |
| 5 | O5 | Leftovers in the meal chat | `buildSystemPrompt` lists the week's leftovers; "Use them up" falls back to a chat request when O4 finds nothing; chat suggestions re-scored before shown; tests with mocked LLM | O4, L1 |
| 6 | O6 | Your own package sizes | Per-user overrides of O1 rows stored with preferences, validated, filtered by `userId`; tests | O1, T5 |

## 10. Sources

- Open Food Facts product schema (`quantity`, `product_quantity`, `product_quantity_unit`):
  https://openfoodfacts.github.io/documentation/docs/Product-Opener/schemas/schemas/product/ ,
  retrieved 2026-12-13.
- Open Food Facts licence (ODbL database, DbCL contents, CC BY-SA images):
  https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/ ,
  retrieved 2026-12-13.
- USDA FoodData Central data dictionary (`branded_food` fields; `market_acquisition.label_weight`):
  https://fdc.nal.usda.gov/portal-data/external/dataDictionary , retrieved 2026-12-13.
- USDA food waste FAQ (31 % of the food supply lost or wasted at retail and consumer levels, 2010
  estimate; consumers "buy or cook more than they need"): https://www.usda.gov/foodwaste/faqs ,
  retrieved 2026-12-13. Context only; no design choice depends on it.
- Package sizes and shelf lives in §4.2 are **estimates** of typical US grocery sizes, not sourced.
