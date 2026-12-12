# Design: workout tracker, Caliber-style (G0)

_Written by the nightly task on 2026-12-11. Status: **draft for James's review**. Nothing here is
built yet. G1–G6 stay `[needs-james]` until the questions in §9 are answered._

## 1. Summary

- Add a **strength-training log** to the app: a library of exercises, reusable **workout
  templates** ("Push day"), and **sessions** where each **set** is `weight × reps` with optional
  RPE and notes.
- The core screen is **live logging on a phone**: one tap to tick a set off, with the numbers from
  **last time you did that exercise** already filled in. Everything else (history, charts, weekly
  summary) is read-only views over the logged sets.
- **Exercise library: seed from [free-exercise-db][fedb]** (800+ exercises, public domain
  ("Unlicense"), JSON with muscles and equipment) and let the user add their own. Seeded into Mongo
  once; no runtime calls to an outside service.
- **Units: store everything in kilograms**, show in the user's chosen unit (lb by default for a US
  user), and remember the unit the set was typed in so 135 lb doesn't come back as 134.99.
- **Progress** uses an **estimated 1RM** (Epley by default) per exercise, plus best set and
  volume. **Weekly summary** counts sets and volume per muscle group.
- It plugs into the **W0 stats engine** as a `workouts` source (W4) with no engine changes, and its
  sessions can later feed the activity data (A1) so the meal chat knows you trained today.
- No new runtime dependencies are needed. Charts can be plain SVG like the rest of the app
  (**to confirm in G5**: no chart library is in `package.json` today).

## 2. What exists today (from the code on `main`, 2026-12-11)

- **Nothing workout-related.** `lib/interfaces.ts` has users, meals, meal plans, chat, ratings,
  recipes and shopping lists. No collection stores exercise data.
- **Data layer pattern:** `lib/datalayer.ts` has one class per collection extending a `DataLayer`
  base with `getDb()`. Every query is filtered by `userId` (the user's email). T4 tests mock
  `lib/db` and assert exact filters. New classes should follow the same pattern.
- **Auth:** API routes check the NextAuth session themselves (S2 will add a shared helper).
  `middleware.ts`'s matcher lists `/dashboard`, `/calendar`, `/profile`, `/onboarding`, `/cookbook`
  (and `/play`) but not `/workouts`, so a new `/workouts` page needs
  either its own session check or a middleware change. `middleware.ts` is on the nightly run's
  "never touch" list, so this is **Q8**.
- **Activity (A1, planned):** `DailyActivity` will have a `workouts[]` list with
  `type, start, durationMinutes, calories`, coming from Apple Health via a Shortcut.
  That is **cardio-style summary data**, not sets and reps. The two fit together (§7) but are
  different records.
- **Stats engine (W1, planned):** `StatsDataSource<T>` with `load(ctx)` and a pure `compute()`.
  See `docs/design/wrapped.md` §4.
- **App shell:** Next.js App Router, Tailwind, Radix, `lucide-react` icons, `motion`, and
  `next-pwa` (F1 plans to replace it with Serwist). The app is already installable as a PWA,
  which suits a gym-floor logger.

## 3. Data model

Plain TypeScript in `lib/interfaces.ts`. Four new collections. All weights stored in **kg**.

```ts
// ─── Workouts ────────────────────────────────────────────────────────────────

export type WeightUnit = "kg" | "lb";

export type MuscleGroup =               // the grouping used for weekly volume (§5.5)
  | "chest" | "back" | "shoulders" | "biceps" | "triceps" | "forearms"
  | "quads" | "hamstrings" | "glutes" | "calves" | "abs" | "other";

export type ExerciseKind = "weight_reps" | "bodyweight_reps" | "duration"; // duration = plank etc.

export interface Exercise {
  _id?: ObjectId;
  slug: string;                 // "barbell_bench_press" — stable id used everywhere
  name: string;
  kind: ExerciseKind;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipment?: string;           // "barbell", "dumbbell", "machine", ...
  instructions?: string[];
  source: "seed" | "user";
  userId?: string;              // set only when source === "user"; seed rows have none
  archived?: boolean;           // user exercises are archived, never deleted (history keeps working)
}

export interface TemplateExercise {
  exerciseSlug: string;
  targetSets: number;           // e.g. 3
  targetReps?: string;          // "8-12" kept as text: ranges are normal
  restSeconds?: number;         // per-exercise rest timer default
  notes?: string;
}

export interface WorkoutTemplate {
  _id?: ObjectId;
  userId: string;
  name: string;                 // "Push day"
  exercises: TemplateExercise[]; // ordered
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkoutSet {
  weightKg?: number;            // absent for bodyweight/duration
  enteredUnit?: WeightUnit;     // what the user typed, so display round-trips exactly
  enteredWeight?: number;       // the number the user typed (135), for display
  reps?: number;
  durationSeconds?: number;     // kind === "duration"
  rpe?: number;                 // 6–10 in 0.5 steps, optional
  isWarmup?: boolean;           // warm-ups don't count toward PRs or volume
  completed: boolean;           // the one-tap tick
  completedAt?: Date;
  notes?: string;
}

export interface SessionExercise {
  exerciseSlug: string;
  exerciseName: string;         // snapshot, so renames don't rewrite history
  sets: WorkoutSet[];
  notes?: string;
}

export interface WorkoutSession {
  _id?: ObjectId;
  userId: string;
  templateId?: string;          // absent for an empty "quick workout"
  name: string;                 // snapshot of the template name or "Workout"
  date: string;                 // "YYYY-MM-DD", the user's local day (same convention as meal plans)
  startedAt: Date;
  finishedAt?: Date;            // absent = in progress (only one at a time per user)
  exercises: SessionExercise[];
  notes?: string;
}
```

Why this shape:

- **One document per session with sets embedded.** A session has ~5 exercises × ~4 sets. Loading
  a whole session for the logging screen is one read, and saving after each tap is one
  `updateOne` on that document. A separate `sets` collection would only pay off with thousands of
  sets per query, which "last 12 weeks of one exercise" does not reach **(estimate: 3 sessions/week
  × 12 weeks = ~36 documents)**.
- **`exerciseSlug` + name snapshot** so history survives renames and archived user exercises.
- **`date` as a local `YYYY-MM-DD` string** matches `DayMeals.date` and makes the stats engine's
  `DateRange` filter trivial.
- **kg as the stored unit, plus what was typed.** Converting back and forth loses precision
  (135 lb = 61.235 kg → 134.999 lb). Keeping `enteredWeight`/`enteredUnit` shows exactly what was
  typed; `weightKg` is used for all maths and for mixing units.
- **`completed` per set** lets the screen prefill a full plan of sets and the user ticks them as
  done; unticked sets are ignored by every stat.
- **No `deleteMany` of history.** Sessions can be deleted one at a time by their owner.

Indexes (created once by G1): `workoutSessions {userId: 1, date: -1}`,
`workoutSessions {userId: 1, "exercises.exerciseSlug": 1, date: -1}` (for "last time" and progress),
`workoutTemplates {userId: 1}`, `exercises {slug: 1}` unique, `exercises {userId: 1}`.

Data layer (G1): `ExerciseData` (search seed + own, create/archive own), `WorkoutTemplateData`
(CRUD, userId-scoped), `WorkoutSessionData` (`start`, `saveSet`/`replaceExercises`, `finish`,
`getInRange`, `getLastForExercise(userId, slug, beforeDate)`, `getHistoryForExercise`). Every
method filtered by `userId`, tested with mocked Mongo like T4.

## 4. Exercise library

| Option | What you get | Licence | Effort | Notes |
|---|---|---|---|---|
| **A. Seed from free-exercise-db** ([repo][fedb]) | 800+ exercises: `name`, `primaryMuscles`, `secondaryMuscles`, `equipment`, `category`, `level`, `instructions[]`, images | **Unlicense** (public domain) ([README][fedb-readme], accessed 2026-12-11) | Small: one import script + mapping its muscle names to our 12 groups | Recommended. Includes stretches and cardio we can filter out by `category` |
| B. wger exercise API ([wger][wger-readme]) | Multilingual exercises with muscles and images | Code AGPL-3.0; exercise data **Creative Commons, licence per entry** ([README][wger-readme], accessed 2026-12-11) | Medium: per-entry licence tracking and attribution | Attribution per exercise is extra work for no gain over A |
| C. Hand-written seed (~60 common lifts) | Exactly the lifts you do | Ours | Small | Fine if 800 is "too many to search"; can be a filtered subset of A |
| D. User-created only | Nothing until you add it | Ours | Smallest | Annoying on day one |

**Recommendation:** A, filtered to `category: "strength"` (plus "powerlifting" / "olympic
weightlifting" if present), **plus user-created exercises** (Q2). Ship the filtered JSON in the
repo (e.g. `lib/workouts/seed/exercises.json`) and import it into Mongo with an idempotent upsert
by `slug`, so re-running the import never duplicates rows. Images: **leave them out at first**
(they're hosted on GitHub raw URLs; hot-linking adds an outside dependency on every page view).
_Unverified:_ the exact list of muscle names in free-exercise-db's `schema.json` (I could not open
it tonight); the mapping table in G2 must be built from that file and unit-tested so no exercise
ends up with no muscle group.

## 5. Screens

All phone-first (one hand, gym lighting). Routes under `/workouts`.

### 5.1 Workouts home (`/workouts`)
- "Start workout" button → pick a template or "Empty workout".
- If a session is in progress, a banner "Resume Push day (started 18:05)" is the only big button.
- List of templates, and the last 5 sessions (date, name, duration, total sets).

### 5.2 Template builder (`/workouts/templates/[id]`)
- Name, then an ordered list of exercises with target sets, target reps (free text "8-12") and rest.
- "Add exercise" opens the library search (§5.6). Reorder with up/down buttons (drag-and-drop is
  fiddly on phones and would likely need a new dependency).

### 5.3 Live logging (`/workouts/session/[id]`) — the main screen
- One card per exercise, each with a row per set: `[ last: 60 kg × 8 ]  [ 62.5 ] kg × [ 8 ]  [✓]`.
- **Prefill rule:** each set's weight and reps start as the **same set number from the last
  completed session that had this exercise** (any template, not only this one). No history → the
  template's target reps and an empty weight. The "last" column always shows what you did last
  time, even after you change the numbers.
- **One tap per set:** tapping ✓ marks the set `completed`, saves the whole session
  (`updateOne`), and starts the rest timer. Editing numbers is optional; the common case is one tap.
- **Steppers** next to the weight (± 2.5 kg / ± 5 lb) and reps (± 1) so typing is rare.
- "+ Set", "+ Exercise", swipe/long-press to delete a set, a notes field per exercise, RPE behind
  an optional "more" toggle so it doesn't clutter the row (Q4).
- **Rest timer:** a bar at the bottom counting down from the exercise's `restSeconds`; vibrates
  (`navigator.vibrate`, Android only, iOS Safari does not support it **(from memory, unverified)**)
  and shows a visual alert at zero. It's computed from a stored end time, not a running counter,
  so it stays right if the phone sleeps.
- **Keep the screen on** while logging with the Screen Wake Lock API
  (`navigator.wakeLock.request("screen")`), re-requested on `visibilitychange`; MDN lists it as
  Baseline 2025, HTTPS only ([MDN][mdn-wakelock], accessed 2026-12-11). If it fails, nothing
  breaks.
- **Saving:** every tick writes to the server. If the request fails (bad gym signal), the set
  stays ticked locally and a "not saved, retrying" badge shows; retried on the next tick or when
  the tab is visible again. Full offline logging waits for F1/F4 (Serwist) (Q6).
- "Finish" sets `finishedAt`, shows a summary card (duration, sets, volume, any new PRs).

### 5.4 History (`/workouts/history`)
- Sessions newest first, grouped by week; tap to open a read-only (editable via "Edit") session.

### 5.5 Exercise progress (`/workouts/exercise/[slug]`)
- Line chart of **estimated 1RM** per session (best set of the day), with best-set and volume
  tabs; table of past sessions below.
- **Estimated 1RM:** Epley, `e1RM = weight × (1 + reps / 30)` ([Topend Sports][topend], accessed
  2026-12-11), with `e1RM = weight` when reps = 1. Brzycki (`weight × 36 / (37 − reps)`, the
  commonly cited form **(from memory, not checked against a primary source tonight)**) is the
  usual alternative; Topend Sports describes it as more conservative. Estimates get worse at high
  reps (the same page says most accurate with 2–10 reps, less above 15), so **sets above 12 reps
  are excluded from e1RM** and warm-ups are excluded everywhere. A pure function
  `estimateOneRepMax(weightKg, reps, formula)` with unit tests.
- **PRs** detected at finish: heaviest weight, best e1RM, most reps at a weight. Stored nowhere;
  computed from history (cheap at this size).

### 5.6 Exercise library search
- Search box (case-insensitive name match) + filter chips for muscle group and equipment.
  Your own exercises first, then seed. "Create exercise" at the bottom (name, kind, muscles).

### 5.7 Weekly summary (`/workouts/week` or a dashboard card)
- **Sets per muscle group** this week: a completed, non-warm-up set counts **1 for each primary
  muscle** and **0.5 for each secondary muscle** (a common counting convention **(my suggestion)**;
  Q5).
- **Volume** (`Σ weightKg × reps`) per muscle group, shown in the user's unit.
- **Consistency:** sessions this week vs. the user's weekly goal (Q7), and a streak of weeks
  that met it.

## 6. Units

- Per-user preference `weightUnit: "kg" | "lb"` on `UserPreferences` (default `lb`, Q3). Settable
  on the profile page and per set on the logging screen (a "kg/lb" tap on the weight field) for
  gyms with mixed plates.
- Conversion: `1 lb = 0.45359237 kg` exactly (the international pound). One shared helper,
  `toKg` / `fromKg` with rounding for display (0.5 kg / 1 lb steps for steppers, 1 decimal place
  in charts). Unit-tested both ways.
- Stats and charts convert from `weightKg` at display time, so changing the preference changes
  every number consistently.

## 7. How it plugs into other planned work

### Stats engine (W0 → W4)
A `workouts` source in `lib/stats/sources/workouts.ts`:

```ts
export const workoutsSource: StatsDataSource<WorkoutSession> = {
  id: "workouts",
  label: "Workouts",
  load: (ctx) => new WorkoutSessionData().getInRange(ctx.userId, ctx.range.from, ctx.range.to),
  compute: (sessions, ctx) => [/* Stat[] below */],
};
```

Stats (`basis` is left unset because planned-vs-eaten doesn't apply; only finished sessions and
completed non-warm-up sets count):

| Stat id | Kind | Example |
|---|---|---|
| `workouts.sessions` | number | 148 workouts |
| `workouts.totalMinutes` | number | 92 hours lifting |
| `workouts.totalVolume` | number | 1.2 million lb moved |
| `workouts.topExercises` | ranking | Bench press 64 sessions, … |
| `workouts.prs` | ranking | Squat e1RM +20 kg, … (first vs. last in range) |
| `workouts.setsByMuscle` | ranking | Chest 410 sets, … |
| `workouts.weeklySeries` | series | sessions per week |
| `workouts.longestStreak` | number | 11 weeks in a row |

Each source compares against the previous equal-length period for free via W5's
`compare=previous`, which James chose for Wrapped. No engine changes are needed.

### Activity data (A1–A5)
- A finished strength session is **also a workout** in the A1 sense. **Option (my suggestion):**
  when a session finishes, upsert it into that day's `DailyActivity` with `source: "app"` and a
  workout `{type: "strength", start, durationMinutes}` (calories left empty: we don't estimate
  them). Then A5's meal-chat context ("you lifted today") works without the chat knowing about
  sets. If the Apple Health Shortcut also reports the same workout (e.g. logged on a watch), the
  two have different `source`s and the dashboard should show the Health one's calories. Q9.

### Meal chat
- Out of scope for G1–G6. Later: "high-protein dinner after leg day" by adding the day's trained
  muscle groups to the prompt next to A5's activity context.

## 8. Effort and risks

- **Size:** G1–G6 are each roughly one nightly item (≤ 400 lines with tests). G4 (live logging)
  is the biggest and may need splitting into G4a (sets, prefill, save) and G4b (rest timer, wake
  lock, retry badge). **(Estimate.)**
- **Risk: UI work can't be checked by the nightly run.** It has no phone and no real data; each UI
  PR will carry a "verify by hand" list. Pure logic (prefill, e1RM, volume, unit conversion) goes
  in `lib/workouts/` as tested functions so the risky maths is covered.
- **Risk: auth on new pages.** `/workouts` isn't covered by `middleware.ts` (Q8).
- **Risk: data entry speed.** If saving after every tap feels slow on gym Wi-Fi, the retry badge
  is the fallback; true offline needs F1.

## 9. Questions for James

1. **Scope for the first version.** (a) Strength only (weight × reps, bodyweight reps, timed holds);
   (b) also cardio entries (distance/time) in the same log; (c) strength now, cardio stays with the
   Apple Health activity data. **Recommendation: (c)** — cardio already arrives via A1–A3.
2. **Exercise library.** (a) Seed from free-exercise-db (strength subset, public domain) + your own
   exercises; (b) a hand-picked ~60-lift seed + your own; (c) only your own. **Recommendation: (a)**;
   (b) if search feels cluttered.
3. **Default unit.** (a) lb; (b) kg; (c) ask on first visit. **Recommendation: (a)** with a per-set
   kg/lb toggle, stored as kg either way.
4. **RPE and notes.** (a) Hidden behind "more" on each set; (b) always visible; (c) leave out.
   **Recommendation: (a).**
5. **Counting sets per muscle group.** (a) primary = 1, secondary = 0.5; (b) primary only;
   (c) primary and secondary both = 1. **Recommendation: (a).**
6. **Offline logging.** (a) Online only with a "not saved, retrying" badge now, full offline after
   F1 (Serwist); (b) build offline (local queue) in G4 itself. **Recommendation: (a)** — F1 is
   already planned and touches the same service worker.
7. **Weekly goal / consistency.** (a) A "workouts per week" goal (e.g. 3) on the profile;
   (b) just show sessions per week with no goal. **Recommendation: (a)**, default 3.
8. **Protecting `/workouts`.** (a) You add `/workouts/:path*` and `/workouts` to `middleware.ts` yourself (the
   nightly run may not touch that file); (b) each page does its own session check and redirect.
   **Recommendation: (a)** — two lines, same as cookbook; API routes check the session
   either way.
9. **Finished sessions as activity.** (a) Write each finished session into A1's daily activity
   (`source: "app"`) so the meal chat sees it; (b) keep them separate. **Recommendation: (a)**, once
   A1 exists.
10. **Templates vs. programs.** (a) Templates only (you pick one each time); (b) also a weekly
    program ("Mon push, Wed pull, Fri legs") that suggests today's template. **Recommendation:
    (a)** for now; (b) is an easy later item.
11. **e1RM formula.** (a) Epley; (b) Brzycki; (c) a setting. **Recommendation: (a)**, sets over 12
    reps excluded.

## Decisions (James, 2026-12-12)

1. **Scope: (c).** Strength now; cardio comes from the Apple Health activity data (A1–A3).
2. **Exercise library: (a).** free-exercise-db seed (strength subset) plus your own exercises.
3. **Default unit: (a) lb**, with a per-set kg/lb toggle, stored as kg.
4. **RPE and notes: (a).** Hidden behind "more" on each set.
5. **Sets per muscle group: (a).** Main muscle = 1, helper muscles = ½.
6. **Offline: (a).** Online only with a "not saved, retrying" badge; full offline after F1.
7. **Weekly goal: (a).** A workouts-per-week goal on the profile, default 3.
8. **Protecting `/workouts`: (a).** James adds the two `middleware.ts` lines himself (tracked as
   G8 in TODO.md; the workout pages wait on it).
9. **Finished sessions as activity: (a)**, with one condition: the meal chat gets only a compact
   summary (one short line per day, last 3 days, only days with activity, never set-by-set detail)
   so the prompt doesn't fill up with unrelated information.
10. **Templates vs. programs: (a).** Templates only for now.
11. **e1RM: (a).** Epley, sets over 12 reps excluded.

## 10. Proposed TODO items (ranked)

Replaces the G1–G6 placeholders in TODO.md if James agrees. All depend on the answers above.

| # | Code | Plain name | Done when | Depends on |
|---|---|---|---|---|
| 1 | G1 | Workout data model + API | Interfaces in §3; `ExerciseData`, `WorkoutTemplateData`, `WorkoutSessionData` userId-scoped with mocked-Mongo tests incl. cross-user isolation; `/api/workouts/templates` and `/api/workouts/sessions` (start, save sets, finish, list by range) with 401/400/200 route tests and strict validation (finite non-negative weight, integer reps 0–100, RPE 6–10) | G0, T5 |
| 2 | G1b | Workout maths helpers | `lib/workouts/`: `toKg`/`fromKg`, `estimateOneRepMax` (Epley, >12 reps excluded), `prefillSets(lastSession, template)`, `weeklyMuscleSets` (Q5 weights), PR detection; pure unit tests with fixtures | T1 |
| 3 | G2 | Exercise library (seed + search) | Filtered free-exercise-db JSON committed with its licence noted; idempotent import (upsert by slug); muscle-name mapping tested so every seed exercise has ≥ 1 group; `GET /api/workouts/exercises?q=&muscle=&equipment=` returns own + seed; create/archive own exercise; tests | G1 |
| 4 | G3 | Workout template builder UI | `/workouts` home + template create/edit/reorder/delete; library search sheet; verify-by-hand list | G2 |
| 5 | G4a | Live logging: sets and prefill | Session screen with prefilled sets from last time, one-tap complete that saves, steppers, add/remove set/exercise, finish summary; prefill logic tested via G1b | G3, G1b |
| 6 | G4b | Live logging: rest timer + keep screen on | End-time-based rest timer with vibrate/visual alert, wake lock with visibility re-request and graceful failure, retry badge for failed saves; timer maths unit-tested | G4a |
| 7 | G5 | History + per-exercise progress (est. 1RM) | History list, read-only session view with edit, exercise page with e1RM/best-set/volume chart (plain SVG) and table; chart data shaping unit-tested | G4a |
| 8 | G6 | Weekly summary | Sets and volume per muscle group, sessions vs. weekly goal, week streak; pure functions tested | G5 |
| 9 | W4 | Workouts stats source | `workoutsSource` with the §7 stats; `compute` unit-tested on a fixture month incl. warm-ups and unticked sets excluded | W1, G1, G1b |
| 10 | G7 | Finished sessions into daily activity | On finish, upsert a `strength` workout into A1 with `source: "app"`; test the upsert shape (if Q9 = a) | G1, A1 |

## Sources

- [fedb]: yuhonas, "free-exercise-db" (GitHub) — https://github.com/yuhonas/free-exercise-db (accessed 2026-12-11)
- [fedb-readme]: free-exercise-db README (licence: Unlicense; fields; 800+ exercises) — https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/README.md (accessed 2026-12-11)
- [wger-readme]: wger README (AGPL-3.0 code, Creative Commons exercise data per entry, REST API) — https://raw.githubusercontent.com/wger-project/wger/master/README.md (accessed 2026-12-11)
- [caliber]: Caliber: Strength Training, App Store listing (free vs. Caliber Plus features; reviews mention seeing last workout while logging and 1RM charts) — https://apps.apple.com/app/id1482405410 (accessed 2026-12-11)
- [mdn-wakelock]: MDN Web Docs, "Screen Wake Lock API" — https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API (accessed 2026-12-11)
- [topend]: Topend Sports, "One Repetition Maximum calculator" (Epley formula; accuracy by rep range) — https://www.topendsports.com/testing/calculators/1repmax.htm (accessed 2026-12-11)
- Codebase facts (§2) are from `lib/interfaces.ts`, `lib/datalayer.ts`, `package.json`, TODO.md and
  `docs/design/wrapped.md` on `main` at `b975123` (2026-12-11).

Caliber is used only as a reference for the feel of the logging screen (last session visible while
logging, per-exercise strength charts); no Caliber design, name or assets are copied.

[fedb]: https://github.com/yuhonas/free-exercise-db
[fedb-readme]: https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/README.md
[wger-readme]: https://raw.githubusercontent.com/wger-project/wger/master/README.md
[caliber]: https://apps.apple.com/app/id1482405410
[mdn-wakelock]: https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API
[topend]: https://www.topendsports.com/testing/calculators/1repmax.htm
