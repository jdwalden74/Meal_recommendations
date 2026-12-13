# Nightly run log

One entry per run, newest at the bottom. Written by the nightly task.

- 2026-12-07 R1 (research) attempt 1 — pr_open — PR #13 — grocery automation: Instacart link default, Kroger cart optional, human finishes checkout
- 2026-12-08 Set up Vitest (T1, code) attempt 1 — pr_open — PR #16 — Vitest 3.2, test/typecheck scripts, cn() smoke test; typecheck fixed; lint has 5 errors already on main
- 2026-12-08 Set up Vitest (T1, code) — merged PR #16 at James's request after fixing main's 5 lint errors (lint now 0 errors)
- 2026-12-09 Research: replacing Gemini (R2, research) attempt 1 — merged — PR #18 — reviews: 1 — Haiku 5.5 ~same cost as Gemini Flash-Lite; switch to JSON-schema {reply, actions}; local Mac models too slow for 25 s timeout, dev only
- 2026-12-09 Extract + test meal-plan validators (T2, code) attempt 1 — merged — PR #19 — reviews: 1 — validators moved to lib/validation.ts unchanged, 69 tests; current gaps (negative/NaN macros, 2026-13-45 dates) pinned not fixed
- 2026-12-10 Research: fitness data integrations (R3, research) attempt 1 — merged — PR #20 — reviews: 1 — iOS Shortcut → token-protected ingest API is the $0 path; Fitbit Web API shut off Nov 2026 (Google Health API needs review); aggregators $300–500/mo
- 2026-12-10 Extract + test LLM action parsing (T3, code) attempt 1 — merged — PR #21 — reviews: 1 — parsers moved to lib/llmActions.ts unchanged, 51 tests; loose validation (impossible dates, NaN macros, extra fields kept) pinned not fixed
- 2026-12-11 Design: Wrapped + general stats engine (W0, design) attempt 1 — merged — PR #23 — reviews: 2 — on-demand stats engine with pluggable sources; app only knows planned (not eaten) meals; 9 questions for James
- 2026-12-11 Data layer tests with mocked MongoDB (T4, code) attempt 1 — merged — PR #24 — reviews: 1 — 21 tests with lib/db mocked; exact filters asserted for prefs, ratings, upsertDay and userId scoping of recipes/shopping lists; mutation-checked by reviewer
- 2026-12-11 Design: workout tracker (G0, design) attempt 1 — merged — PR #26 — reviews: 1 — strength log with sessions/embedded sets, free-exercise-db seed (public domain), kg storage, Epley e1RM, workouts stats source; 11 questions for James. Run started 13:18 ET (outside the nightly window, no daytime message), so no further items started
- 2026-12-11 daytime run fired 13:28 ET, after its 1:00 PM start cutoff — no item started
- 2026-12-12 API route auth + validation tests, part 1 (T5a, code) attempt 1 — merged — PR #27 — reviews: 2 — meal-plan + chat routes: 401 without session, 400 on bad bodies with data layer untouched; malformed JSON now 400 not 500; llm/ratings/preferences split to part 2 (T5a-2) for size
- 2026-12-12 Design: auto recipes + guided cook mode (K0, design) attempt 1 — merged — PR #28 — reviews: 1 — on-demand schema-checked recipe per meal (~$0.0004 each), stored as cookbook recipes linked by recipeId, structured steps without migration, absolute-time timers; cook mode wake-lock bug found; 10 questions for James
- 2026-12-12 API route auth + validation tests, part 2 (T5a-2, code) attempt 1 — merged — PR #29 — reviews: 1 — llm, ratings, preferences: 401/400 tests with data layer and LLM untouched; ratings/preferences malformed or null body now 400 not 500; T5a done, T5b left
- 2026-12-13 Design: leftover-aware meal planning (O0, design) attempt 1 — merged — PR #34 — reviews: 1 — deterministic package-rounding scorer + hand-curated package-size table (FDC has no package sizes, OFF is ODbL), suggestions-only 'Use them up' swaps from cookbook then chat; 8 questions for James
- 2026-12-13 API route auth + validation tests, part 3 (T5b, code) attempt 1 — merged — PR #35 — reviews: 2 — cookbook (+[id], upload) and shopping-list: 401/400/user-isolation tests; bad JSON bodies and non-multipart uploads now 400 not 500 via shared readJsonObject; recommendations + login left (login has no session check)
