---
name: debug-root-cause
description: Systematic debugging - reproduce with a failing test, narrow down with evidence, find the root cause rather than the symptom, and fix it with a regression test. Use for bug reports, failing tests, CI failures, crashes, "it doesn't work" or flaky behaviour.
---

# Debugging to the root cause

## 1. Reproduce
- Get the exact failure: command, input, error text, stack trace. For CI, read the job log, not the
  summary.
- Turn it into the **smallest failing automated test** you can. A bug you can't reproduce, you can't
  claim to have fixed; if you truly can't, say so and add logging or a guard instead of guessing.

## 2. Narrow down with evidence
- Write the hypothesis down before testing it ("the week start is computed in UTC, so Sunday-evening
  users get next week"). Check one hypothesis at a time.
- Shrink the input; bisect the code path (or `git bisect` for regressions, with the failing test as
  the check).
- Read the actual values (a temporary assertion or log), don't assume them. Remove temporary logging
  before committing.

## 3. Find the root cause
Ask "why?" until the answer is a decision in the code, not a symptom: "the page crashes" → "`steps`
is a string" → "old recipes stored strings" → "readers don't normalize stored data". Fix where the
wrong assumption lives, and check other callers that share it.

## 4. Fix and guard
- The failing test now passes; add neighbouring cases (boundaries, empty, the same bug's siblings).
- Don't widen a type, catch-and-ignore, or retry to make a symptom go away.
- "Flaky" is a symptom: find the race, the time dependency (fake the clock) or the shared state.
- In the write-up: cause, fix, and how the test proves it, in three lines.
