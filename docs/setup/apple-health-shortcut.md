# Setup guide: Apple Health Shortcut (A4)

_Written by the nightly task on 2026-12-31 for James. Uses the activity ingest API (A3) and the
"Activity tokens" card on the profile page (A2). Sources were read 2026-12-31 and are listed at the
end. Steps marked **(unverified)** follow how the Shortcuts app is generally laid out but could not
be confirmed on an Apple page tonight: if your phone shows something different, go by the phone._

## What this unlocks

Once a day your iPhone sends yesterday's **steps**, **active calories** and (optionally)
**workouts** from Apple Health to the app. They are stored as your `apple_health` activity now; nothing in the app shows them
yet. They will appear in Wrapped's activity stats once the Wrapped page is built, and on the
dashboard card and in the meal-chat context once A5 is built.
Nothing changes your calorie target unless you turn that on later (A6).

## At a glance

| | |
|---|---|
| Cost | $0. Shortcuts is built into iOS; no Apple Developer account needed. |
| Time | About 15 minutes on the phone. |
| What you need | An iPhone with Apple Health data, the app's web address, and an activity token. |
| Env vars | None. The token is created on the profile page, not in `.env.local`. |
| Who can do this | Anyone with an account in the app; each person uses their own token. |

## What you'll need to do (checklist)

1. [ ] Create an activity token on the profile page and copy it.
2. [ ] Build the Shortcut below on your iPhone and paste the token into it.
3. [ ] Run it once by hand and allow Health access when asked.
4. [ ] Add a daily automation at a time your phone is usually **unlocked**.
5. [ ] Check that yesterday's numbers arrived.

## 1. Create a token

1. Sign in to the app and open **Profile**.
2. In the **Activity tokens** card, click **Create token** and name it after the phone (e.g. "iPhone").
3. Click **Copy**. The token is shown only once: the app stores just a fingerprint (SHA-256 hash) of
   it. If you lose it, revoke it on the same card and create a new one.

Treat the token like a password: anyone who has it can write activity data into your account (but
can't read anything).

## 2. What the Shortcut sends

One `POST` request to `https://YOUR-APP-ADDRESS/api/activity/ingest` (replace `YOUR-APP-ADDRESS`
with the address you open the app at) with these headers:

| Header | Value |
|---|---|
| `Authorization` | `Bearer ` followed by your token (one space after `Bearer`) |
| `Content-Type` | `application/json` (Shortcuts sets this when the body is JSON) |

and this body. This is the exact shape the app checks; a test runs this sample through the app's
validator, so it stays correct when the API changes:

```json
{
  "days": [
    {
      "date": "2026-12-30",
      "steps": 8412,
      "activeCalories": 520,
      "workouts": [
        {
          "type": "running",
          "start": "2026-12-30T07:05:00-05:00",
          "durationMinutes": 32,
          "calories": 310
        }
      ]
    }
  ]
}
```

Rules the app enforces (anything else gets a `400` and nothing is saved):

- `days`: 1 to 14 days, each date only once. Re-sending a day **replaces** what was stored for it,
  so sending the same day twice is safe.
- `date`: `YYYY-MM-DD`, a real calendar date.
- `steps` (0–200,000) and `activeCalories` (0–20,000): plain numbers, not text. Decimals are fine.
- `workouts`: a list, which may be empty (`[]`), of at most 20 workouts. Each has `type` (short
  text), `start` (date and time, e.g. `2026-12-30T07:05:00-05:00`), `durationMinutes`
  (0–1,440) and optionally `calories` (0–10,000; leave the key out when there's no value, since an
  empty or text value is rejected). No other fields are allowed, at any level.
- Always give `start` a time zone (`-05:00` or `Z`). The app does **not** reject a time without one,
  but it would read it in the server's time zone and store the wrong time.

Answers: `200 {"saved": 1}` means it worked; `401` means the token is missing, mistyped or revoked;
`400` gives the rule that failed in `error`.

## 3. Build the Shortcut

Open **Shortcuts** → **+** → name it "Send activity". Add these actions in order (search for each
name in the action search bar).

**Yesterday, as a full calendar day**

1. **Date**: set to `Current Date`.
2. **Adjust Date**: `Get Start of Day` of the Date. Rename the result "Today".
3. **Adjust Date**: Subtract `1` `days` from "Today". Rename the result "Yesterday"
   (long-press → Rename).
4. **Adjust Date**: Add `1` `days` to "Yesterday". Rename the result "Day end".
5. **Format Date**: "Yesterday", Date Format `Custom`, format string `yyyy-MM-dd`, Time Format
   `None`. Rename the result "Day".

Steps 2–4 make the Shortcut read exactly midnight to midnight of the day it labels, whatever time
it runs **(unverified: action and option names as in current iOS)**.

**Steps and active calories**

6. **Find Health Samples**: Type `Steps`, add a filter `Start Date` `is between` "Yesterday" and
   "Day end" (tap each date field and pick the variable). Leave Group By off **(unverified: filter
   wording as in current iOS)**.
7. **Calculate Statistics**: `Sum` of the Health Samples. Rename the result "Steps".
8. **Find Health Samples**: Type `Active Energy`, same filter as step 6.
9. **Calculate Statistics**: `Sum` of those samples. Rename the result "Active kcal".
   If the sum looks about 4 times too big, it is in kilojoules: switch Health's energy unit to
   kilocalories **(unverified: where that setting lives differs between iOS versions)**.

**Build the body**

10. **Dictionary** with these items (tap **Add new item** for each, and pick the type shown):

   | Type | Key | Value |
   |---|---|---|
   | Text | `date` | the "Day" variable |
   | Number | `steps` | the "Steps" variable |
   | Number | `activeCalories` | the "Active kcal" variable |
   | Array | `workouts` | leave empty (see "Adding workouts") |

   Picking **Number** matters: a value sent as text (`"8412"`) is rejected.
11. **List** with that Dictionary as its only item. Rename the result "Days".

**Send it**

12. **Get Contents of URL**: URL `https://YOUR-APP-ADDRESS/api/activity/ingest`. Tap **Show More**:
    - Method: `POST`
    - Headers: add `Authorization` with value `Bearer ` + paste your token **(unverified on
      Apple's page, which doesn't cover headers; the header field is there in current iOS)**.
    - Request Body: `JSON`, one item: Array, key `days`, value the "Days" variable.
13. **Show Result** (optional while testing; remove it once it works so the automation runs
    silently).

Tap **▶︎** to run it once. iOS asks for permission to read Steps and Active Energy: allow both. You
should see `{"saved":1}`.

### Adding workouts (optional)

Workouts you log in the app's workout tracker are already recorded on their own; this part is only
for workouts tracked by the Watch or other apps. It is **(unverified)**: Find Health Samples'
workout support differs between iOS versions, so treat it as a starting point.

1. Before step 10: **Find Health Samples**, Type `Workouts`, same date filter as step 6.
2. **Repeat with Each** sample, and inside the loop a **Dictionary** with:
   `type` (Text: the sample's workout type), `start` (Text: the sample's Start Date run through
   **Format Date** with format `ISO 8601`, which includes the time zone), `durationMinutes`
   (Number: the sample's Duration in minutes) and `calories` (Number) only when the sample has
   a value: leave the key out otherwise.
3. After **End Repeat**, use the loop's result ("Repeat Results") as the `workouts` value in step 10
   instead of the empty array.

If the request fails with `400` after adding workouts, check that the numbers are Number items, not
Text, and that no `calories` key is empty. Also check `start` ends with a time zone (the app accepts
it without one, but stores the wrong time).

## 4. Run it every day (and the locked-phone caveat)

Apple Health data is encrypted while the iPhone is **locked**, so a Shortcut that runs at night on a
locked phone may read nothing and send zeros ([Apple: Protecting user privacy][apple-privacy]).
Run it at a time the phone is usually **unlocked**:

1. Shortcuts → **Automation** → **+** → **Time of Day**.
2. Pick a time you're normally using your phone, e.g. **8:30 AM**, Daily (or use **Alarm** → "is
   stopped", if you stop an alarm every morning).
3. Choose **Run Immediately** (Time of Day is one of the automations Apple lets run without asking
   ([Apple: Add automations][apple-automations])), then pick the "Send activity" Shortcut.

Because yesterday is complete by the morning and re-sending a day overwrites it, a morning run is
both accurate and safe to repeat. If a day is ever missed (phone off, no signal), run the Shortcut
by hand. It only sends yesterday; to back-fill an older day, change step 3's `1` to the number of
days back (the date label and every Find Health Samples filter follow it), run it once, then set
it back to `1`.

Another user of this approach reports having to open the Health app once a day before the
automation worked ([Intervals.icu forum][intervals-forum]). If your numbers arrive as zeros, open
Health once and run the Shortcut again.

## 5. Check it worked

- Run the Shortcut by hand with **Show Result** in place: `{"saved":1}` means the day was stored.
- `{"error":"Unauthorized"}`: re-copy the token (or create a new one) and check there is exactly one
  space after `Bearer`.
- `{"error":"..."}` with a `400`: the message names the rule that failed; compare your Dictionary
  with the sample in section 2.

## Sources

- [apple-shortcuts-api]: Apple Support, "Request your first API in Shortcuts on iPhone or iPad" —
  https://support.apple.com/guide/shortcuts/apd58d46713f/ios (methods and JSON request body; stored
  copy 2026-12-29, read 2026-12-31)
- [apple-automations]: Apple Support, "Add automations to Shortcuts on iPhone or iPad" —
  https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios (via
  `docs/research/fitness-integrations.md`, read 2026-12-10)
- [apple-privacy]: Apple Developer, "Protecting user privacy" (HealthKit) —
  https://developer.apple.com/documentation/healthkit/protecting-user-privacy (via
  `docs/research/fitness-integrations.md`, read 2026-12-10)
- [intervals-forum]: Intervals.icu forum, "Getting wellness data from your Apple Watch via Apple
  Shortcuts" — https://forum.intervals.icu/t/getting-wellness-data-from-your-apple-watch-via-apple-shortcuts/86164
  (community post, read 2026-12-31)
- The JSON shape and limits come from this repo: `app/api/activity/ingest/route.ts` and
  `validateActivityIngest` in `lib/validation.ts`.

[apple-shortcuts-api]: https://support.apple.com/guide/shortcuts/apd58d46713f/ios
[apple-automations]: https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios
[apple-privacy]: https://developer.apple.com/documentation/healthkit/protecting-user-privacy
[intervals-forum]: https://forum.intervals.icu/t/getting-wellness-data-from-your-apple-watch-via-apple-shortcuts/86164
