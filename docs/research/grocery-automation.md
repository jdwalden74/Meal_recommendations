# Research: automated grocery ordering (R1)

_Written by the nightly task, 2026-12-07. Sources were read on 2026-12-07 unless noted.
Anything marked **(unverified)** could not be confirmed from an official page tonight._

**Goal from TODO.md:** meal plan → ingredient basket at a store the user picks → approval
email → order delivered.

**Short answer:** the first three steps are buildable today with legitimate, free APIs. The
last step, actually placing and paying for the order, is **not** available to a small
third-party app from any major US grocer. The realistic design ends with the user tapping
through checkout in the grocer's (or Instacart's) own app, with the cart already full.

---

## 1. What the app has today

| Piece | Where | Shape | Gap for grocery ordering |
|---|---|---|---|
| Meal plan | `MealPlanData`, `Meal` in `lib/interfaces.ts` | `Meal.ingredients?: string[]` | LLM meals have free-text ingredient strings with **no quantity or unit** (see the prompt contract at `app/api/llm/route.ts:43`). |
| Cookbook recipes | `Recipe.ingredients: RecipeIngredient[]` | `{ name, amount, unit }` | Structured. Good input. Meals aren't linked to recipes yet (F5 is `[needs-james]`). |
| Shopping lists | `ShoppingListData`, `/api/shopping-list` | `ShoppingListItem { name, amount, unit, checked, recipeId? }` | Already the right shape for a "basket". Lists can be seeded from one recipe; there's no "whole week" builder yet (F7 is `[needs-james]`). |
| Email | none | — | No email provider in `package.json`. |
| Scheduled jobs | none | — | No `vercel.json` crons or worker. |

So the natural pipeline is **meal plan → `ShoppingList` (the basket) → provider adapter**, and
most of the new code is the week-level list builder plus the provider adapters.

---

## 2. Grocers and platforms: what each allows

| Platform | Product search | Put items in a cart | Checkout / payment via API | Access & cost | Verdict |
|---|---|---|---|---|---|
| **Instacart Developer Platform (IDP)** | Indirect: Instacart matches by item name | Yes, as a hosted **shopping-list or recipe page** link; the user picks a store, then adds/checks out | **No.** Terms forbid a non-Instacart checkout | Self-serve keys in a developer dashboard (dev + prod). Instacart may require an application and approve at its discretion. No fees stated, may change. | **Best default.** Covers many retailers through one integration. |
| **Kroger Public API** (Kroger, Ralphs, Fred Meyer, King Soopers, Harris Teeter…) | Yes (`GET /products`, by location) | Yes, `PUT /cart/add` to the shopper's real Kroger cart (OAuth authorization-code, `cart.basic:write`) | **No.** Public API stops at add-to-cart | Free developer account. Rate limit reported ~10k calls/day **(unverified, from a third-party API mirror)** | **Best "direct" option** if the user shops at a Kroger banner. |
| **Walmart** | Affiliate/Walmart.io product APIs need affiliate approval | A widely used affiliate **add-to-cart URL** with item IDs and quantities **(unverified: no official doc found tonight)** | No | Affiliate program via Impact | Fallback only; needs Walmart item IDs, so matching is on us. |
| **Amazon Fresh / Whole Foods** | PA-API 5 was retired in 2026 (deprecated Apr 30, endpoint off May 15). Its replacement, the Creators API, needs an approved Associates account with **≥10 qualifying sales in the last 30 days** | The old "Add to Cart form" was documented under PA-API 5; whether it still works for Fresh is **(unverified)** | No | Effectively unavailable to a new app | Not viable. |
| **Target, Costco, Aldi, Publix, H-E-B, Whole Foods direct** | No public consumer API found | — | — | — | Reach them through Instacart (many are on it) or not at all. |
| **Instacart Connect, Kroger Partner API, Amazon Business Cart API** | — | — | Some have order/checkout capability | Built for retailers or enterprise procurement under contract | Out of scope for this app. |

Notes:
- **Instacart IDP details.** `POST /idp/v1/products/products_link` takes a `title` and
  `line_items` (each a `name` used as the search term, plus `line_item_measurements` of
  `quantity` + `unit`; optional `upcs`/`product_ids`, `brand_filters`, `health_filters`) and
  returns a `products_link_url`. `expires_in` is optional (max 365 days). There is **no
  retailer field**: the shopper picks the store after opening the link, and the FAQ says you
  can't send users to a specific merchant. Units must come from Instacart's units list or
  quantity matching fails.
- **Instacart terms worth knowing:** no scraping; no non-Instacart checkout; don't show priced
  items from several retailers on one screen; don't move items between retailer baskets;
  Instacart data can't be shared with third parties; Instacart may start charging or cap usage.
- **"A store the user picks."** Only Kroger lets *us* pin the store (location ID). With Instacart
  the user picks the store on Instacart's page. If James wants "pick your store in our app",
  that only works for Kroger banners.

---

## 3. Fallbacks where no API exists

| Fallback | How | Risk |
|---|---|---|
| Shareable list | Email/print the merged list; "copy to clipboard"; export to Apple Reminders/Google Keep via share sheet | Zero risk, manual shopping. Works for every store. |
| Hosted cart link | Instacart link (any Instacart store), Walmart add-to-cart URL **(unverified)** | User finishes checkout. Low risk. |
| **Browser automation** (Playwright logs into the grocer and checks out) | Store the user's grocer password + card, drive the site headless | **Not recommended.** Breaks grocer ToS (Instacart §3.5(e) bans scraping), breaks whenever the site changes, trips bot detection and MFA, means storing other sites' passwords, and puts us on the hook for wrong orders charged to a real card. |

---

## 4. Ingredient → product matching

This is the hard part, and it's mostly ours to own.

1. **Normalize before matching.** Merge the week: same ingredient + compatible unit → sum
   ("2 tbsp olive oil" + "1/4 cup olive oil" → 6 tbsp). Needs a small unit table (volume,
   weight, count) and a name normalizer (lowercase, strip "chopped", "fresh", plurals).
2. **Free-text LLM ingredients.** `Meal.ingredients` is `string[]` with no amounts. Options:
   (a) change the `<meal_action>` contract to emit `{name, amount, unit}` (cleanest, touches
   the LLM route and its tests), (b) parse strings with a rule-based parser, or (c) a second
   LLM call to structure them. (a) is recommended long-term; (b) is a cheap stopgap.
3. **Package rounding.** Recipes need "6 tbsp olive oil"; stores sell 500 ml bottles. Instacart
   does this rounding on its side from `line_item_measurements`. For Kroger we'd pick a product
   from search results and buy quantity 1 unless the need exceeds one package.
4. **Pantry staples.** Salt, oil, spices shouldn't be reordered weekly. Keep a per-user
   "pantry, don't buy" list and let the approval page untick items. (Instacart recipe pages
   have an `enable_pantry_items` option; shopping-list pages don't.)
5. **Remember choices.** For direct-cart providers, store `{ingredientKey → productId}` per
   user once they confirm a product, so matching improves over time.
6. **Substitutions** (out of stock) are handled by the grocer's shopper at fulfilment time on
   both Instacart and Kroger. We don't need to solve them.

---

## 5. The approval email

**Provider.** Resend's free plan: 3,000 emails/month, 100/day, 3 domains; Pro is $20/month.
That is plenty for this app. It can be called with plain `fetch` (no new runtime dependency),
needs a verified sending domain (DNS records), and an API key James would create.
Postmark or AWS SES would work too; SES is cheaper at scale but more setup.

**Secure one-click approve / reject.** Email security scanners such as Microsoft Defender Safe
Links open links in emails automatically, so **a GET link must never approve anything by
itself.** Design:
- The email links to `/basket/<id>/review?t=<token>`. That page shows the basket and has
  **Approve** / **Reject** buttons that POST.
- Token: 32+ random bytes, stored **hashed** with the basket, single-use, bound to the user and
  basket, expires (suggest 48 h). Optionally also require a signed-in session to approve (the
  user already has Google sign-in).
- Approve → build the Instacart link or push to the Kroger cart, then redirect the user there.
- **No reply → nothing happens.** The basket expires and no order is created. Fail closed.
  Optionally a reminder email at 24 h.

**Payment and liability.**
- We never touch payment. Card details stay with Instacart/Kroger. That keeps the app out of
  PCI scope and means we can't place a wrong order on someone's card.
- The user checks the cart in the grocer's app before paying, so mismatched products,
  quantities and prices are caught by a human.
- If Instacart's affiliate program is used, links carry a tracking ID; that's revenue, not
  liability, but it brings Instacart's affiliate terms into play (not reviewed here).
- Grocer data (product names, prices) can't be redistributed (Instacart §3.5(c)).

---

## 6. Recommended architecture

```
Meal plan (week)  ─┐
Cookbook recipes ──┼─► Basket builder (pure TS: merge, normalize units, drop pantry items)
Pantry list ───────┘        │
                            ▼
                    ShoppingList (existing collection, + status: draft|sent|approved|expired)
                            │
             weekly cron ───┤ (Vercel Cron → /api/basket/weekly, secret-protected)
                            ▼
                   Approval email (Resend via fetch) ─► /basket/[id]/review (POST approve/reject)
                            │ approve
                            ▼
                  GroceryProvider interface
             ┌──────────────┼───────────────────┐
     InstacartLinkProvider  KrogerCartProvider   PlainListProvider
     (any Instacart store,  (Kroger banners,     (email/print/share;
      user checks out)       user OAuth, items    works everywhere)
                             land in real cart)
```

- `GroceryProvider` is a small interface: `prepare(basket) → { kind: "redirect", url } |
  { kind: "cart_filled", url } | { kind: "list" }`. Every provider is mockable, so all of it can
  be unit-tested without calling a real service.
- Start with **PlainList + Instacart**. Add **Kroger** only if James shops at a Kroger banner,
  because it needs a second OAuth flow and token storage (separate from NextAuth; must not
  touch `lib/auth.ts`).

## 7. Verdict: fully automatic vs. human finishes checkout

**Human finishes checkout.** No major US grocer offers a public API that places and pays for a
consumer order on behalf of a third-party app. Instacart's terms explicitly forbid a
non-Instacart checkout, and Kroger's public API stops at add-to-cart. Full automation would
require browser automation with stored grocer passwords and cards, which breaks ToS and is
fragile and risky. The honest best case is: **plan → basket → email → one tap to approve →
grocer app opens with the cart filled → user taps "Place order"**. That last tap is maybe 30
seconds of work and is also the safety check.

---

## 8. Open decisions for James

1. **Which store(s) do you actually use?** If a Kroger banner: add the Kroger direct-cart
   provider (recommended then). If not: Instacart only (recommended default).
2. **LLM ingredient format.** Change `<meal_action>` to emit `{name, amount, unit}`
   (recommended), or parse free-text strings?
3. **Overlap with F7.** B1 below *is* F7 (weekly shopping list from the meal plan) extended to
   LLM meals. Recommend merging them: un-park F7 as B1.
4. **Keys and accounts** (you, not the nightly run): an Instacart developer key, a Resend
   account + verified domain, and (if Kroger) a Kroger developer app. Nightly runs will mock all
   of these.
5. **Schedule.** Which day/time should the weekly basket email go out?

---

## 9. Proposed TODO items (ranked)

| Rank | ID | Title | Done when | Depends on |
|---|---|---|---|---|
| 1 | B1 | Week basket builder | Pure function `buildBasket(mealPlan, recipes, pantry)` in `lib/grocery/` merges ingredients across a week, normalizes units (volume/weight/count table), drops pantry items, returns `ShoppingListItem[]`; unit tests cover merging, unit conversion, unknown units, empty plan. | T1 |
| 2 | B2 | Structured ingredients from the LLM | `<meal_action>` emits `{name, amount, unit}` ingredients; old string format still accepted and parsed by a rule-based fallback; LLM parsing tests updated and extended. | T3, James decision #2 |
| 3 | B3 | `GroceryProvider` interface + PlainList and Instacart providers | Interface in `lib/grocery/providers.ts`; Instacart provider builds the `products_link` request (units mapped to Instacart's list) and returns the URL; tested with mocked `fetch`; no real calls. | B1 |
| 4 | B4 | Basket approval flow | `ShoppingList` gains `status` + hashed single-use token + expiry; `/basket/[id]/review` page with POST approve/reject; GET never mutates; tests for expiry, reuse, wrong user, reject. | B3 |
| 5 | B5 | Approval email via Resend | `lib/email.ts` sends via `fetch` to Resend (no SDK dependency), env var documented; template renders basket summary + review link; tests with mocked `fetch`. | B4 |
| 6 | B6 | Weekly basket job | Secret-protected `/api/basket/weekly` + `vercel.json` cron; builds baskets for opted-in users and sends emails; idempotent per user/week; tests with mocked data layer + email. | B5 |
| 7 | B7 | Kroger direct-cart provider (only if James uses Kroger) | Kroger OAuth (authorization code, `cart.basic:write`) stored per user separately from NextAuth; location picker; product search + remembered choices; `PUT /cart/add`; all mocked in tests. | B3, James decision #1 |
| 8 | B8 | Pantry list UI | Users can mark ingredients as "always have"; B1 excludes them; tests for API validation. | B1 |

---

## Sources

All accessed 2026-12-07.

- Instacart — Create shopping list page (API reference): https://docs.instacart.com/developer_platform_api/api/products/create_shopping_list_page
- Instacart — Developer Platform FAQ: https://docs.instacart.com/developer_platform_api/faq
- Instacart — Get an API key: https://docs.instacart.com/developer_platform_api/get_started/api-keys
- Instacart — Developer Platform terms (last updated July 3, 2024): https://docs.instacart.com/developer_platform_api/guide/terms_and_policies/developer_terms
- Instacart — Developer Platform overview: https://docs.instacart.com/developer_platform_api
- Kroger Developer portal (Cart API, public vs partner): https://developer.kroger.com/reference/api/cart-api-public and https://developer.kroger.com/documentation/api-products/public/cart/overview (**could not be fetched tonight; robots.txt unreachable**)
- Kroger API endpoint/scope summary (third-party mirror of the OpenAPI spec, used in place of the official page): https://jentic.com/apis/kroger.com/kroger.md
- Amazon — PA-API 5 deprecation notice: https://affiliate-program.amazon.com/creatorsapi/docs/en-us/paapiv5-deprecation
- PA-API 5 shutdown dates and Creators API eligibility (secondary source): https://dev.to/th3nate/amazon-pa-api-v5-is-shutting-down-april-30-2026-here-is-what-changes-at-the-auth-layer-22ek
- Walmart affiliate program terms (Apr 2026): https://affiliates.walmart.com/terms
- Microsoft Defender for Office 365 — Safe Links (URL scanning at click time): https://learn.microsoft.com/en-us/defender-office-365/safe-links-about
- Resend pricing: https://resend.com/pricing

---

## Decisions (James, 2026-12-07)

1. **Store:** must work for whatever store the user chooses, with as much coverage as possible. → Instacart is the default provider because it covers the widest range of stores. That includes James's store, Wegmans: Instacart delivers from all Wegmans stores (Instacart newsroom, company.instacart.com, accessed 2026-12-07). A plain shopping list is the universal fallback, and the Kroger direct cart is an extra provider for Kroger-family stores.
2. **Structured ingredients:** yes. The meal chat (Gemini or its replacement) must return `{name, amount, unit}`. This also enables a later feature: **leftover-aware planning** (maximize ingredient overlap across the week, avoid leftover partial packages).
3. **Weekly shopping list (the cookbook idea) is merged into the weekly basket builder.**
4. **Accounts:** anything that needs an account James must create (Instacart developer key, Resend, Kroger) gets a step-by-step setup guide and an explicit notification. Everything that can be built before the account exists is built now, behind mocks and env flags.
5. **Approval email:** goes out on **Sunday** for review.
