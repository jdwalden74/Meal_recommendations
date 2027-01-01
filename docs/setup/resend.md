# Setup guide: Resend (approval emails) (SG2)

_Written by the nightly task on 2026-12-14 for James; updated 2027-01-01. The approval email (B5)
is in `lib/grocery/approvalEmail.ts` and `lib/email.ts`. It stays **off** until the key below
exists. Nothing sends it on a schedule until the Sunday basket job (B6)._

## What this unlocks

Every Sunday the app builds next week's grocery basket and **emails you a link** to review it
("Approval email", B5, and "Sunday basket job", B6). You open the link, check the basket and press
**Approve** or **Reject** on the page. The email itself never approves anything (decided in the
grocery research, 2026-12-07: email scanners click links automatically). Resend is the service that
actually sends that email.

## At a glance

| | |
|---|---|
| Sign-up page | https://resend.com (**Get started**) |
| Cost | **Free plan:** 3,000 emails/month, **100/day**, 3 domains, 30-day log retention. Pro is $20/month (50,000 emails, 10 domains, no daily cap). This app sends about one email per user per week, so Free is plenty. |
| Time to get going | Account and key: minutes. Domain verification: "often within 15 minutes", up to 72 hours for DNS to spread. |
| Env vars | `RESEND_API_KEY` (turns the feature on), `EMAIL_FROM` (the sender address, required once the key is set), and `NEXTAUTH_URL` (already set for sign-in; the email's review link is built on it) |
| Do you need a domain? | To email **anyone else**: yes, one you own. To email **only yourself** while testing: no (see "No domain yet?"). |
| Who can do this | Only James: it needs his own account. The nightly task never signs up for anything. |

## What you'll need to do (checklist)

1. [ ] Create a Resend account with the email address you want the basket emails sent to.
2. [ ] Decide on a sending domain (or skip for now: see "No domain yet?").
3. [ ] Add the domain in Resend and copy its DNS records to wherever the domain's DNS lives.
4. [ ] Wait for **Verified**, then add a DMARC record.
5. [ ] Create a **Sending access** API key and copy it (it's shown only once).
6. [ ] Put `RESEND_API_KEY` and `EMAIL_FROM` in `.env.local` and in the deployed app's settings.
7. [ ] Send the test email below.

## Step by step

### 1. Create the account

1. Go to https://resend.com and click **Get started**.
2. Sign up with the address you want the weekly emails to reach (your own Gmail is fine).
   This matters: without a verified domain, Resend only lets you send **to the address your Resend
   account was created with**.
3. Confirm your email when Resend asks.

No card is needed for the Free plan **(not stated on the pricing page; unverified)**.

### 2. Pick a sending domain

You need a domain you control, like `example.com`. Resend recommends sending from a
**subdomain**, so problems with app email can't hurt your main domain's reputation. Suggested:
`mail.<your-domain>`, so emails come from e.g. `Meal Planner <basket@mail.example.com>`.

A `*.vercel.app` address can't be used: you can't add DNS records to a domain you don't own.

### 3. Add the domain in Resend

1. In the Resend dashboard, open **Domains** → **Add Domain**.
2. Type the subdomain (e.g. `mail.example.com`).
3. **Region:** pick the one closest to you (for the US East Coast, the US region).
4. Leave the custom return-path setting at its default.
5. Resend now shows a **Records** tab with three records. Copy each **exactly**:

| Type | Name (what to type) | Value | Why |
|---|---|---|---|
| MX | `send` (Resend shows the full name; type only the part before your domain) | copy from Resend, priority `10` | Bounce handling (part of SPF setup) |
| TXT | `send` | copy from Resend (starts `v=spf1`) | SPF: says Resend may send for you |
| TXT | `resend._domainkey` | copy from Resend (a long key) | DKIM: signs your emails |

The names above are what Resend's Vercel guide shows for a root domain. With a subdomain like
`mail.example.com`, Resend shows longer names (e.g. `send.mail`): always copy what **your**
Records tab says.

### 4. Add the records where your DNS lives

- **Domain on Vercel:** easiest is **Auto Configure** on Resend's domain page, which asks to
  connect to Vercel and adds the records for you. Manually: Vercel → **Domains** → your domain →
  add each record, typing only the part of the name before your domain.
- **Cloudflare:** add each record; if any is a CNAME, turn the orange "proxy" cloud **off**, or
  verification never completes.
- **Elsewhere (GoDaddy, Porkbun, Squarespace, Route 53…):** Resend has a guide per provider; see
  Sources.

Then click **Verify DNS Records** in Resend. It often turns **Verified** within 15 minutes; DNS
can take up to 72 hours. If it's still not verified after 72 hours, click **Restart verification**
and check the records are public with Resend's `dns.email` checker (linked from the add-a-domain page).

### 5. Add DMARC (after it's verified)

Resend suggests a DMARC record once the domain is verified; it helps emails land in the inbox
rather than spam. A safe starting record, added at your DNS provider:

| Type | Name | Value |
|---|---|---|
| TXT | `_dmarc` | `v=DMARC1; p=none;` |

`p=none` only monitors; it never blocks mail **(standard DMARC; not from Resend's docs)**. If your
main domain already has a `_dmarc` record, leave it alone: it covers subdomains too.

### 6. Create the API key

1. Dashboard → **API Keys** → **Create API Key**.
2. Name: `meal-planner`.
3. Permission: **Sending access** (it can only send email, nothing else).
4. Domain: restrict it to your sending domain.
5. Copy the key (starts `re_`). **Resend shows it only once.** If you lose it, delete it and make a
   new one.

### 7. Put the key in the app

Local development: in `.env.local` in the project root (never committed), add:

```
RESEND_API_KEY=re_paste-your-key-here
# Must use your verified domain.
EMAIL_FROM=Meal Planner <basket@mail.example.com>
```

Deployed app: add the same two names and values wherever its other variables live (Vercel:
Project → **Settings** → **Environment Variables**; the AWS setup in `aws/` lists them in its task
definition), then redeploy.

Never paste the key into code, a GitHub issue or a chat. If it leaks, delete it in **API Keys**
and create a new one.

### 8. Check it works

From a terminal (Mac: the Terminal app). Replace `KEY`, the `from` address and `YOU@gmail.com`:

```bash
curl -s -X POST https://api.resend.com/emails \
  -H "Authorization: Bearer KEY" \
  -H "Content-Type: application/json" \
  -d '{"from":"Meal Planner <basket@mail.example.com>","to":["YOU@gmail.com"],"subject":"Resend test","text":"It works."}'
```

- **Works:** you get back `{"id":"…"}` and the email arrives (check spam the first time).
- **403 about `resend.dev`:** you're using the testing sender and sending to someone other than
  your account address (see below), or your domain isn't verified yet.
- **401:** the key is wrong or was copied with a space.
- **429:** too many requests (the limit is 10 per second) or the 100/day free quota is used up;
  the daily quota resets at midnight UTC.

To test without sending to a real inbox, use `"to":["delivered@resend.dev"]` (or
`bounced@resend.dev` to see a bounce). These still count toward the quota.

## No domain yet?

Two options, cheapest first:

1. **Just you, no domain (works today).** Use Resend's testing sender `onboarding@resend.dev` as
   `EMAIL_FROM`. Resend only delivers it to the address your Resend account uses, so this works
   while you're the app's only user, as long as that address is also the one you sign in to the
   app with. It stops working the moment the app emails anyone else, and it may land in spam more
   often **(our guess, not Resend's statement)**.
2. **Buy a domain** (from Vercel, Cloudflare, Porkbun, etc.; typically around $10–15/year for a
   `.com` **(unverified, varies by registrar)**), then follow steps 2–5. If you buy it on Vercel,
   Resend's **Auto Configure** does the DNS for you.

Recommendation: start with option 1 so B5 can be tried end to end, and buy a domain before anyone
else uses the app.

## How the app will use it (for reference)

| Piece | Behavior |
|---|---|
| Off switch | No `RESEND_API_KEY` → no email is sent and no approval link is issued. Tests always mock `fetch`; nothing reaches Resend. |
| Request | `POST https://api.resend.com/emails` with `Authorization: Bearer <key>` and `from`, `to`, `subject`, plus `html` and `text` bodies. Plain `fetch`, no Resend SDK (no new dependency). |
| No duplicates | No `Idempotency-Key`: each send issues a fresh one-time link (replacing the last), so if Resend dropped a "repeat" the only email delivered would hold a dead link. The weekly basket job (B6) never re-sends a week's basket once it is pending or decided; a send that fails withdraws the pending approval, so the next run sends it. (Rare catch: if Resend accepts an email but the 10 s timeout fires first, that email's link is withdrawn and the next run sends a second one.) |
| What the email contains | The basket's items and the review link only. The link opens a page; approving is a button **on the page** (a POST), never the link itself. |

## Proposed TODO items (ranked)

| # | Code | Plain name | Done when | Depends on |
|---|---|---|---|---|
| 1 | B5 (exists) | Approval email | Already in TODO.md. Should read `RESEND_API_KEY` and a sender variable (`EMAIL_FROM` proposed here), and treat a missing key as "email off" (built in B5, without an `Idempotency-Key`: see "No duplicates" above) | B4, SG2 |
| 2 | SG0 (proposed in SG1) | Add `.env.example` | Also list `RESEND_API_KEY` and `EMAIL_FROM`. **James's item:** the nightly task may not touch `.env*` files | — |

## Sources

All retrieved 2026-12-14.

- Resend pricing (Free: 3,000/month, 100/day, 3 domains; Pro $20/month): https://resend.com/pricing.md
- Sending limits (10 requests/second per team, daily quota resets midnight UTC): https://resend.com/docs/knowledge-base/resend-sending-limits
- Domains overview (subdomain recommendation, DMARC after verification): https://resend.com/docs/dashboard/domains/introduction.md
- Add a domain (steps, region, 15 min to 72 h, Cloudflare proxy warning): https://resend.com/docs/dashboard/domains/add-a-domain
- Vercel DNS guide (Auto Configure; `send` MX/TXT and `resend._domainkey` TXT records): https://www.resend.com/docs/dashboard/domains/vercel
- Other DNS providers (Cloudflare, Route 53, GoDaddy, Porkbun, Squarespace…): https://resend.com/docs/guides/dns/cloudflare and neighboring pages **(found in search, not opened)**
- Testing sender only reaches your own address (403 error): https://resend.com/docs/knowledge-base/403-error-resend-dev-domain
- Create an API key (Sending access, domain restriction, shown once): https://www.resend.com/docs/create-an-api-key.md
- Send email API (endpoint, fields, `Idempotency-Key` valid 24 h): https://www.resend.com/docs/api-reference/emails/send-email.md
- Test addresses (`delivered@`, `bounced@resend.dev`; count toward quota): https://www.resend.com/docs/dashboard/emails/send-test-emails.md
- Grocery research (approval design, Sunday email): `docs/research/grocery-automation.md`
