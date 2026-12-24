---
name: test-design
description: How to decide what to test and write tests that read like a spec and actually catch bugs - behaviour over implementation, boundaries, table-driven cases, mocks only at system edges, and a mutation self-check. Use when writing or reviewing tests, or when a change needs tests.
---

# Designing tests that catch bugs

## What to test
- **Behaviour the caller relies on:** outputs, side effects (what was saved, sent, called), errors.
  Not private helpers or the order of internal calls.
- **Boundaries:** empty, one, many; min/max and one past; zero/negative/NaN; missing vs. null;
  dates at month/year ends and time-zone edges; unicode and very long strings.
- **The unhappy paths:** unauthenticated, wrong user, invalid input, dependency failure/timeout.
- For a bug fix: the exact failing case first, then its siblings.

## How to write them
- One behaviour per test; the name states it as a fact ("rejects a timer shorter than 5 seconds").
- Arrange / act / assert visibly in the test; shared setup only for what every test needs.
- Many cases of one rule → **one table** (`it.each` / `pytest.mark.parametrize`), not copies.
- Mock only at the edges (network, database driver, clock, randomness, browser APIs). Fake time
  instead of sleeping. Don't mock the module under test.
- Assert on exact values where they matter; `toMatchObject`/`expect.any` only for what's irrelevant.

## The mutation self-check (do this before calling tests done)
For each important line you added, ask: **if I broke this line, would a test fail?** Actually try
the key ones: flip a condition, drop a call, return early, change a constant. If everything stays
green, the test is missing or too loose. Reviewers do this too.

## Smells
Tests that pass with the code deleted; snapshots nobody reads; asserting a mock was called with
whatever the mock returned; `sleep`; tests depending on order or on today's date; giant fixtures
hiding the one field that matters.
