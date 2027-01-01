# Setup guide: Instacart Developer Platform (SG1)

_Written by the nightly task on 2026-12-13 for James; updated 2027-01-01. The Instacart provider
("Grocery provider layer: plain list + Instacart", B3) is in `lib/grocery/providers.ts`. It stays
**off** until the key below exists, and the plain shopping list keeps working without it. The
"Shop on Instacart" button comes with the basket review page (B4)._

## What this unlocks

With an Instacart key, the weekly grocery basket gets a **"Shop on Instacart"** button. The app
sends the week's ingredients to Instacart, gets back a link, and opens it. On Instacart's page you
pick your store (Wegmans included), review the items and check out yourself. The app never places
or pays for an order (that was decided in the grocery research, 2026-12-07, and Instacart's terms
forbid any other checkout anyway).

## At a glance

| | |
|---|---|
| Sign-up page | https://www.instacart.com/company/business/developers ("Apply today") |
| Dashboard (keys) | https://dashboard.instacart.com/ |
| Cost | **No fees are stated** in the docs we read. Instacart's terms say it may start charging or cap usage later. |
| Time to get going | Development key: after your application is accepted **(timing unverified)**. Production: Instacart says the whole path "from access request to demo approval and production key access is approximately 30–40 days". |
| Env vars | `INSTACART_API_KEY` (required to turn the feature on), `INSTACART_API_URL` (optional, defaults to the development server) |
| Who can do this | Only James: it needs his own account and agreement to Instacart's terms. The nightly task never signs up for anything. |

## What you'll need to do (checklist)

1. [ ] Apply for developer access.
2. [ ] Once accepted, create a **Development** key in the dashboard and copy it.
3. [ ] Put the key in `.env.local` (and in Vercel for the deployed app).
4. [ ] Run the test request below and check you get a link back.
5. [ ] Later, when the feature works on development: create a **Production** key, which starts
       Instacart's review, then switch `INSTACART_API_URL` to production.

## Step by step

### 1. Apply for access

1. Open https://www.instacart.com/company/business/developers and click **Apply today**.
2. Fill in the form. We couldn't see the form's questions without applying **(unverified)**; expect
   to describe the app. A one-line description you can use: _"A personal meal-planning app that
   turns a weekly meal plan into an Instacart shopping list link; the user picks the store and
   checks out on Instacart."_
3. Wait for the acceptance email. It gives you access to the Instacart Developer Dashboard.

### 2. Create a development key

1. Sign in at https://dashboard.instacart.com/.
2. Go to **API Keys** → **Create New API Key**.
3. Name it something clear, e.g. `Meal app – development`.
4. Choose **Development**.
5. If it asks for a permission level, the lowest one that can create shopping lists is enough
   (the docs list Read-only, Read-write and Admin; avoid Admin).
6. Click **Generate Key** and **copy it now**: the dashboard won't show the full key again. It looks
   like `keys.` followed by a long code.

### 3. Put the key in the app

Local development: open `.env.local` in the project root (create it if it doesn't exist; it's never
committed) and add:

```
INSTACART_API_KEY=keys.paste-your-key-here
# Optional. Development server is the default; use production only after approval.
INSTACART_API_URL=https://connect.dev.instacart.tools
```

Deployed app (Vercel): Project → **Settings** → **Environment Variables** → add the same two
names and values → redeploy.

Never paste the key into code, a GitHub issue or a chat.

### 4. Check it works

From a terminal (Mac: the Terminal app), replace `KEY` with your key:

```bash
curl -s https://connect.dev.instacart.tools/idp/v1/products/products_link \
  -H "Authorization: Bearer KEY" \
  -H "Content-Type: application/json" \
  -d '{"title":"Test list","line_items":[{"name":"cilantro"},{"name":"flour tortillas"}]}'
```

- **Works:** you get back `{"products_link_url": "https://…"}`. Open that link in a browser: you
  should see an Instacart shopping list asking you to pick a store.
- **401 / unauthorized:** the key is wrong, was copied with a space, or isn't a development key.
- **429:** too many requests; wait a minute and retry. Instacart doesn't publish exact limits.

Once the basket review page (B4) is built, it also has a "Shop on Instacart" button you can try instead.

### 5. Going live (production)

Only needed for the deployed app, and only once the feature works on development.

1. Check Instacart's pre-launch checklist (linked from the approval page in Sources).
2. In the dashboard, create a **Production** key. Creating it **starts Instacart's review**; the
   key shows "Pending approval" and doesn't work until approved.
3. Instacart's reviewers check that the app follows their terms and API spec, handles errors, and
   that you have an **Instacart Enterprise Help Desk** account for support. Create that account if
   the dashboard asks for it.
4. You get an email when it's approved (or denied, with a way to get the reasons and resubmit).
5. Set `INSTACART_API_KEY` to the production key and `INSTACART_API_URL=https://connect.instacart.com`
   in Vercel, then redeploy.

Approval also comes with an invitation to Instacart's affiliate program (via Impact.com), which pays
for orders made through your links. That's optional; if you want it, Instacart also checks for a
"Tastemakers" account during review. The app doesn't need it.

## Rules the app will follow (from Instacart's terms)

- Checkout happens on Instacart only; the app never collects payment.
- No scraping Instacart, and Instacart data isn't shared with anyone else.
- The app can't choose the store for you: you pick it on Instacart's page.
- Ingredient units must come from Instacart's list of units, or quantity matching fails; B3 maps
  ours to theirs.

## How the app will use it (for reference)

| Piece | Behavior |
|---|---|
| Off switch | No `INSTACART_API_KEY` → no Instacart button; the plain shopping list still works. Tests always use a mocked Instacart. |
| Request | `POST {INSTACART_API_URL}/idp/v1/products/products_link` with `Authorization: Bearer <key>`, a `title` and `line_items` (`name`, plus amount and unit as `line_item_measurements`). |
| Response | `products_link_url`, opened in a new tab. Links don't expire unless we set `expires_in` (max 365 days). |

## Proposed TODO items (ranked)

| # | Code | Plain name | Done when | Depends on |
|---|---|---|---|---|
| 1 | B3 (exists) | Grocery provider layer: plain list + Instacart | Already in TODO.md. Should read `INSTACART_API_KEY` and `INSTACART_API_URL` (default development) as named here | B1, SG1 |
| 2 | SG0 | Add `.env.example` | CLAUDE.md says to copy `.env.example`, but the repo has none. A file listing every variable in CLAUDE.md's table plus `INSTACART_API_KEY` / `INSTACART_API_URL`, with empty values. **James's item:** the nightly task may not touch `.env*` files | — |

## Sources

All retrieved 2026-12-13.

- Instacart — Get started (sign-up link; "approximately 30–40 days" to production):
  https://docs.instacart.com/developer_platform_api/get_started/overview
- Instacart — Get an API key (dashboard steps, key format, permission levels):
  https://docs.instacart.com/developer_platform_api/get_started/api-keys
- Instacart — Approval process (production review, Help Desk account, affiliate invitation):
  https://docs.instacart.com/developer_platform_api/guide/concepts/launch_activities/approval_process
- Instacart — API reference overview (base URLs, Bearer header, 429 rate limiting):
  https://docs.instacart.com/developer_platform_api/api/overview
- Instacart — Create shopping list page (`/idp/v1/products/products_link`, `expires_in`):
  https://docs.instacart.com/developer_platform_api/api/products/create_shopping_list_page
- Instacart — Developer Platform terms (checkout, scraping, data sharing, future fees):
  https://docs.instacart.com/developer_platform_api/guide/terms_and_policies/developer_terms
  (summarised in `docs/research/grocery-automation.md`, 2026-12-07)
