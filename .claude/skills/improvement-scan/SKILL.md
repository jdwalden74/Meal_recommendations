---
name: improvement-scan
description: Find, rank and pick self-directed code-improvement or security work in a repo when there is no queued task (e.g. the nightly TODO list is empty). Produces a short ranked candidate list and one chosen, small, reviewable change. Use when asked to "find something worth fixing", "improve the codebase" or when a work queue runs dry.
---

# Finding improvement work

The goal is the **most valuable small change**, not the most changes. One real bug or security hole
fixed with a test beats five cosmetic edits.

## 1. Know what's already known
- Read `CLAUDE.md` (quality bar, architecture) and any audit or review docs (e.g. `docs/*audit*.md`,
  `docs/research/`), the work queue (`TODO.md`) and the run's log/state. Skip anything already queued,
  already tried, marked for the owner to decide, or listed under "Questions for <owner>".
- Never pick something whose real answer is a product or design decision. Write it down for the
  owner instead.

## 2. Scan, cheapest signal first (stop once you have ~5 good candidates)
1. **Security** (use the `security-audit` skill's checklist): data access not scoped to the signed-in
   user, unvalidated input reaching a database query or the file system, secrets in code, high or
   critical advisories in `npm audit --omit=dev` / `pip-audit` (only when installed) that have a
   non-breaking fix.
2. **Correctness:** `// TODO`/`FIXME` near real logic, swallowed errors (`catch {}` with no reason),
   unchecked `JSON.parse`, missing `await`, off-by-one in date/week math, behaviour oddities listed in
   audit docs. Each must be provable with a failing test.
3. **Test gaps:** coverage report (`npm test -- --coverage` if configured), untested branches in
   `lib/` and API routes. Prefer code that handles money, auth, user data or dates.
4. **Simplification:** duplication across files, dead exports (`grep` for the name), functions doing
   several jobs. Only where the simpler version is obvious.

## 3. Rank
Score each candidate: **impact** (security > data loss > wrong behaviour > missing tests > readability)
× **confidence** you can prove it with a test, ÷ **size**. Drop anything that:
- needs a new runtime dependency, a schema or data migration, or an auth/session change;
- would exceed ~200 changed lines;
- changes user-visible behaviour that isn't clearly a bug.

## 4. Pick and frame
Write the chosen item like a queued task, so the reviewer can judge it:

```
<Plain name> (I-<YYYY-MM-DD>-<n>)
- Why: <the concrete problem, with file:line and how it shows up>
- Change: <the smallest fix>
- Done when: <observable result + the test that proves it>
- Kind: security | bug | tests | simplification
- Not doing: <tempting adjacent work left out>
```

Keep the other ranked candidates (one line each) for the PR's "Not done" section, so the next run
doesn't rediscover them.
