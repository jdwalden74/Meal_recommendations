# Research: fitness data integrations (R3)

_Written by the nightly task, 2026-12-10. Sources were read 2026-12-09/10 (several were served
from a stored copy; the retrieval date is shown in the Sources list). Anything marked
**(unverified)** could not be confirmed on an official page tonight. Anything marked
**(estimate)** is my own reasoning or arithmetic, not a published number._

**Short answer:** for James alone, the cheapest working path is an **iOS Shortcuts automation that
POSTs yesterday's totals (steps, active calories, workout minutes) to a new token-protected API
route** once a day. It costs nothing, needs no Apple developer account and no app review, and can
be built and tested entirely with mocks. Its weak spots are that it only works for people willing
to set up a Shortcut, and that Health data is encrypted while the iPhone is locked, so a run at a
fixed time may fail if the phone hasn't been unlocked. Direct web APIs are worth adding later for
specific devices (the **Google Health API**, which replaced the Fitbit Web API in November 2026,
and **Strava** for workouts). Paid aggregators (Terra, Junction) start at **$300–$500/month** and
only make sense if the app gets many outside users. A native companion app is the "real product"
answer for iPhone users but costs $99/year plus weeks of work.

---

## 1. What the app has today

- **No fitness data at all.** There is no collection, interface or route for steps, calories
  burned or workouts.
- The only related field is `UserPreferences.caloricTarget` (`lib/interfaces.ts`), a fixed daily
  calorie goal set on `app/profile/page.tsx` and injected into the LLM prompt
  (`app/api/llm/route.ts:175`).
- Auth is NextAuth with Google OAuth and JWT sessions (`lib/auth.ts`). Every API route checks
  `getServerSession`. **That matters here:** a phone automation or a webhook from another service
  can't carry a NextAuth session cookie, so any "push" integration needs its own credential
  (a per-user ingest token, see §4).
- Planned features that would consume fitness data: the **Wrapped / stats engine (W0, W4)** and
  the **workout tracker (G0–G6)**. A simple first use is "today you burned N extra calories →
  adjust today's target / suggest a bigger dinner" **(my suggestion, not an existing plan)**.

What the app would actually need, at minimum **(estimate)**: one row per user per day with
`steps`, `activeCalories`, and a list of workouts (type, start, duration, calories). Heart rate is
not needed for meal planning; skipping it keeps the data less sensitive.

---

## 2. The options

### 2.1 iOS Shortcuts automation → our API (Apple Health)

**How it works:** the Shortcuts app's **Find Health Samples** action reads from Apple Health on the
phone, and **Get Contents of URL** can send a `POST` with a JSON request body
([Apple: Request your first API in Shortcuts][apple-shortcuts-api]). A **Time of Day** personal
automation can run it daily, and Apple says some personal automations "can run without asking you
for confirmation"; Time of Day is one of them ([Apple: Add automations][apple-automations]).
People already do exactly this to push daily wellness numbers to Intervals.icu
([Intervals.icu forum][intervals-forum]).

- **Data:** anything in Apple Health that Find Health Samples can query: steps, active energy,
  workouts, heart rate. The Shortcut can sum the samples for "yesterday" before sending, so our API
  only gets daily totals.
- **Effort:** small on our side (one route + token management + a data model). The Shortcut itself
  is built by hand on the phone; we'd publish a step-by-step guide or a shared iCloud Shortcut link.
- **Cost:** $0. No Apple Developer Program membership needed.
- **Privacy/security:** data leaves the phone only as daily totals the user chose. The request must
  carry a secret token (Shortcuts can set headers on Get Contents of URL; Apple's page only
  documents the body, so headers are **(unverified on Apple's page)**, though the Intervals.icu
  example authenticates with an API key). Store only a hash of the token; let the user revoke it.
- **Reliability caveats:**
  - Apple: "the device encrypts the HealthKit store when the user locks the device. As a result,
    your app may not be able to read data from the store when it runs in the background"
    ([Apple: Protecting user privacy][apple-privacy]). A Shortcut running at 3 AM on a locked phone
    may get nothing. **Mitigation (estimate):** run it at a time the phone is usually unlocked, or
    trigger it on an event the user does daily (e.g. when an alarm is stopped), and make the API
    idempotent so re-sending a day overwrites it.
  - The Intervals.icu author reports having to open the Health app once a day for it to work
    ([forum][intervals-forum]), which fits the lock-screen behaviour above.
  - No guaranteed delivery: if a day is missed, the next run should send the last few days, not just
    yesterday.
- **Other users?** Yes, technically: any iPhone user can install the Shortcut and paste their own
  token. Realistically it's a power-user feature.

**Paid shortcut-free variant:** the third-party app **Health Auto Export** can send Health data to a
REST API automatically; that feature needs its Premium tier ($1.99/month, $6.99/year or $24.99
lifetime per its App Store page) ([App Store][hae]). Same token-protected endpoint on our side, but
its payload format would have to be read from its docs before building **(unverified)**. Good
fallback if the home-made Shortcut proves flaky.

### 2.2 Native companion app (React Native / Capacitor)

A real iOS app can use HealthKit directly. With Capacitor, a plugin such as
`@capgo/capacitor-health` reads HealthKit on iOS and Health Connect on Android, including steps,
active/basal/total calories, heart rate and workouts ([plugin README][capgo]).

- **Effort:** large. A second build target, Xcode, signing, App Store review, plus background-sync
  code that copes with the locked-store problem (reads fail while locked; sync on unlock)
  ([Apple: Protecting user privacy][apple-privacy]).
- **Cost:** Apple Developer Program, **$99/year**; HealthKit is one of the capabilities membership
  unlocks ([Apple: What's included][apple-dev]). Apple also requires a privacy policy and limits
  how HealthKit data may be used and shared ([Apple: Protecting user privacy][apple-privacy]).
- **Other users?** Yes. This is the only route that's smooth for ordinary iPhone users.
- **Verdict:** right answer only if the app is going to be distributed to other people. Not worth it
  for James alone.

### 2.3 Android Health Connect

Health Connect is an **on-device** Android API (no REST endpoint we could call from the server
**(my reading of the docs; I could not fetch the Health Connect FAQ tonight)**). Reading requires
a native Android app. Apps can read data from up to **30 days before the first permission grant**
unless they request `PERMISSION_READ_HEALTH_DATA_HISTORY`, and background reads need
`READ_HEALTH_DATA_IN_BACKGROUND` ([Android: Read raw data][hc-read]).

- **Effort/cost:** same companion-app effort as 2.2 (a Capacitor plugin covers both); Google Play
  developer account fee not checked tonight **(unverified)**.
- **Verdict:** only relevant together with 2.2. James uses an iPhone (implied by the R3 brief), so
  low priority.

### 2.4 Direct web APIs

| Service | Data | Access | Cost | Works for other users? |
|---|---|---|---|---|
| **Google Health API** (was Fitbit Web API) | Steps, active energy burned, total calories, exercise sessions, heart rate ([data types][gh-types]) | Google OAuth 2.0. **All scopes are "Restricted"**, so a production app needs Google's privacy and security review ([About][gh-about]) | No price listed ([About][gh-about]); the restricted-scope review may carry a third-party assessment cost **(unverified)** | Yes, after review. For testing, Google OAuth apps can usually add a few test users without review **(unverified for this API)** |
| **Strava** | Workouts (activities) only; no all-day steps | OAuth. New apps start in **"Single Player Mode": one athlete (the developer)**; 200 requests/15 min, 2,000/day ([Strava rate limits][strava]) | Free | Only after Strava raises the athlete limit (forum threads report long waits **(unverified)**) |
| **Garmin Connect Developer Program** | Health, activity, workouts | Application and approval; **"only for business use"** ([Garmin FAQ][garmin]) | No licensing fee, but some metrics may need a fee/minimum device order ([Garmin FAQ][garmin]) | Yes, if approved; personal projects are not eligible |

Important date: the **Fitbit Web API was turned off on 2 November 2026** (requests now return
410 Gone); the Google Health API is its replacement ([About the Google Health API][gh-about]). Any
old tutorial using `api.fitbit.com` is obsolete.

Apple Health has no equivalent web API (HealthKit data is stored locally on the device
([Apple: Protecting user privacy][apple-privacy])).

### 2.5 Third-party aggregators

| Aggregator | Lowest plan | What you get |
|---|---|---|
| **Terra** | **$499/month** ($399/month billed yearly), 100,000 credits ≈ 500 connected sources; 30-day money-back; no free tier listed ([Terra pricing][terra]) | One API for many wearables; Apple Health via their mobile SDK (so still needs a native app; the pricing page implies it but doesn't say so outright **(unverified)**) |
| **Junction** (formerly Vital) | **$300/month** for 1–500 connected users; free sandbox for building ([Junction pricing][junction]) | 300+ device integrations, a "Link" connection widget |

**Verdict:** these save integration work for a product with many users across many devices. For one
user they cost more per month than the rest of the app combined. Note that for Apple Health they
still need code running on the phone, so they don't remove the native-app problem.

---

## 3. Comparison

| Option | Steps | Active cal | Workouts | HR | Effort | Cost | Other users | Fits now? |
|---|---|---|---|---|---|---|---|---|
| iOS Shortcut → API | ✓ | ✓ | ✓ | ✓ | Small | $0 | Power users | **Yes** |
| Health Auto Export → API | ✓ | ✓ | ✓ | ✓ | Small | ~$7/yr per user | Power users | Fallback |
| Native app (iOS + Android) | ✓ | ✓ | ✓ | ✓ | Large | $99/yr + | Everyone | Later |
| Google Health API (Fitbit/Pixel) | ✓ | ✓ | ✓ | ✓ | Medium | Free + review | After review | If James has a Fitbit/Pixel Watch |
| Strava | ✗ | per workout | ✓ | per workout | Medium | Free | Limited | Workouts only |
| Garmin | ✓ | ✓ | ✓ | ✓ | Medium | Free/fees | Business only | No |
| Terra / Junction | ✓ | ✓ | ✓ | ✓ | Medium | $300–$500/mo | Yes | No |

---

## 4. Recommendation

1. **Build a provider-neutral "daily activity" model and an ingest API first.** One document per
   `(userId, date, source)` with `steps`, `activeCalories`, `workouts[]`, and `receivedAt`, upserted
   so a re-send overwrites. Every later source (Shortcut, Google Health, Strava, a native app)
   writes into the same shape. This also becomes the "activity" data source for the W0 stats
   engine.
2. **Per-user ingest tokens.** A signed-in user creates a token on the profile page (shown once,
   stored as a SHA-256 hash, revocable). The ingest route accepts `Authorization: Bearer <token>`
   instead of a NextAuth session. It must live outside `app/api/auth/` and needs no change to
   `lib/auth.ts` or `middleware.ts` (the middleware matcher only covers page paths such as `/dashboard`, `/calendar`, `/profile`, `/cookbook`, not `/api/*`).
   Validate strictly (dates, non-negative numbers, sane maxima, max days per request) and
   rate-limit.
3. **Write the Shortcut guide** (`docs/setup/apple-health-shortcut.md`): the exact actions, how to
   paste the token, and the "run when the phone is unlocked" advice. No account needed, so no 🔑.
4. **Use it:** show today's activity on the dashboard and pass it to the LLM prompt as context
   (e.g. "burned 600 active kcal yesterday"). Whether it should *change* the calorie target
   automatically is a judgment call for James (see questions below).
5. **Later, only if needed:** Google Health API (if James wears a Fitbit or Pixel Watch), Strava for
   workouts, and a Capacitor companion app if the app goes to other people. Skip Garmin and paid
   aggregators.

### Open questions for James (not blocking the first items)

1. Which devices do you actually use (Apple Watch, Fitbit/Pixel, Garmin, just the phone)? This
   decides whether Google Health or Strava is ever worth adding. *Recommendation: start with the
   Shortcut regardless; it covers anything that writes to Apple Health.*
2. Should burned calories **raise the daily calorie target automatically**, only be **shown**, or be
   given to the meal chat as context? *Recommendation: show + LLM context first; automatic target
   changes later, with a cap.*
3. Is this for you only, or should other users be able to connect? *Recommendation: you only for
   now; this keeps us off the native-app and API-review paths.*

---

## 5. Proposed TODO items (ranked)

| # | Code | Plain name | Done when | Depends on |
|---|---|---|---|---|
| 1 | A1 | Daily activity data model | `DailyActivity` interface in `lib/interfaces.ts` and an `ActivityData` class in `lib/datalayer.ts` with `upsertDay(userId, date, source, data)` and `getRange(userId, from, to)`; all queries filtered by `userId`; tests with mocked Mongo assert the exact filters | T4 |
| 2 | A2 | Activity ingest tokens | Profile page can create / list / revoke a token; only the SHA-256 hash is stored; token shown once; tests cover create, hash-only storage, revoke, cross-user isolation | A1, S2 |
| 3 | A3 | Activity ingest API | `POST /api/activity/ingest` accepts a Bearer ingest token and up to 14 days of `{date, steps, activeCalories, workouts[]}`; validates and upserts idempotently; 401 for bad/revoked tokens, 400 for bad bodies (data layer not called); tests for all of these | A2 |
| 4 | A4 | Apple Health Shortcut guide | `docs/setup/apple-health-shortcut.md` with exact Shortcut steps, the JSON shape A3 expects, token setup, and lock-screen caveat; a sample payload in the doc matches A3's validator (checked by a test that parses it) | A3 |
| 5 | A5 | Show activity on the dashboard + LLM context | Dashboard card with yesterday's/today's steps and active calories; LLM system prompt includes the last 3 days of activity when present; prompt snapshot tests updated | A3, S4 |
| 6 | A6 | Google Health API provider | OAuth connect flow + daily sync into `DailyActivity`, behind `GOOGLE_HEALTH_ENABLED` (off by default), fully mocked in tests, plus `docs/setup/google-health.md` (🔑) | A1, James answers Q1 |
| 7 | A7 | Strava workouts provider | Strava OAuth + webhook/sync of workouts into `DailyActivity.workouts`, behind `STRAVA_ENABLED`, mocked tests, `docs/setup/strava.md` (🔑) | A1, James answers Q1 |
| — | A8 | Native companion app (parked) | Only if the app is opened to other users: separate design doc first | James decision |

---

## Decisions (James, 2026-12-10)

1. **Devices:** Apple Health is enough for now, via the iOS Shortcut. Build source-neutral so
   other providers can be added later.
2. **Calorie target:** whether activity changes the daily target is a per-user setting
   (off / show only / adjust with a share and a cap), not a fixed product decision.
3. **Audience:** James only for now; the native app stays parked.
4. **Items:** the approved items are in TODO.md as A1–A6, with the Google Health, Strava and native-app
   items parked as A7–A9. They replace the table in §5. A2 depends on T5 (not S2), and A5 only on A3
   (not S4), so the fitness work isn't stuck behind the simplification phase.

## Sources

All accessed 2026-12-09/10 by the nightly task.

- [apple-shortcuts-api]: Apple Support, "Request your first API in Shortcuts on iPhone or iPad" — https://support.apple.com/guide/shortcuts/apd58d46713f/ios (stored copy 2026-12-09)
- [apple-automations]: Apple Support, "Add automations to Shortcuts on iPhone or iPad" — https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios (stored copy 2026-12-10)
- [apple-privacy]: Apple Developer, HealthKit "Protecting user privacy" — https://developer.apple.com/documentation/healthkit/protecting-user-privacy (stored copy 2026-12-10)
- [apple-dev]: Apple Developer Program, "What's included" — https://developer.apple.com/programs/whats-included/ (accessed 2026-12-10)
- [intervals-forum]: Intervals.icu forum, "Getting wellness data from your Apple Watch via Apple Shortcuts" — https://forum.intervals.icu/t/getting-wellness-data-from-your-apple-watch-via-apple-shortcuts/86164 (community post, accessed 2026-12-10)
- [hae]: App Store, "Health Auto Export – JSON+CSV" — https://apps.apple.com/us/app/health-auto-export-to-csv/id1115567069 (stored copy 2026-12-10)
- [capgo]: `@capgo/capacitor-health` 8.7.0 README — https://cdn.jsdelivr.net/npm/@capgo/capacitor-health@8.7.0/README.md (stored copy 2026-12-09)
- [hc-read]: Android Developers, Health Connect "Read raw data" — https://developer.android.com/guide/health-and-fitness/health-connect/develop/read-data (accessed 2026-12-10)
- [gh-about]: Google for Developers, "About the Google Health API" — https://developers.google.com/health/about (stored copy 2026-12-09)
- [gh-types]: Google for Developers, "Google Health API data types" — https://developers.google.com/health/data-types (stored copy 2026-12-09)
- [strava]: Strava Developers, "Rate Limits" — https://developers.strava.com/docs/rate-limits/ (stored copy 2026-12-09)
- [garmin]: Garmin Connect Developer Program FAQ — https://developer.garmin.com/gc-developer-program/program-faq (accessed 2026-12-10)
- [terra]: Terra pricing — https://tryterra.co/pricing (stored copy 2026-12-09)
- [junction]: Junction pricing — https://www.junction.com/pricing (stored copy 2026-12-09)

[apple-shortcuts-api]: https://support.apple.com/guide/shortcuts/apd58d46713f/ios
[apple-automations]: https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios
[apple-privacy]: https://developer.apple.com/documentation/healthkit/protecting-user-privacy
[apple-dev]: https://developer.apple.com/programs/whats-included/
[intervals-forum]: https://forum.intervals.icu/t/getting-wellness-data-from-your-apple-watch-via-apple-shortcuts/86164
[hae]: https://apps.apple.com/us/app/health-auto-export-to-csv/id1115567069
[capgo]: https://cdn.jsdelivr.net/npm/@capgo/capacitor-health@8.7.0/README.md
[hc-read]: https://developer.android.com/guide/health-and-fitness/health-connect/develop/read-data
[gh-about]: https://developers.google.com/health/about
[gh-types]: https://developers.google.com/health/data-types
[strava]: https://developers.strava.com/docs/rate-limits/
[garmin]: https://developer.garmin.com/gc-developer-program/program-faq
[terra]: https://tryterra.co/pricing
[junction]: https://www.junction.com/pricing
