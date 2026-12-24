---
name: safe-refactor
description: How to restructure code with no behaviour change - pin current behaviour with characterization tests first, move in small verified steps, and prove nothing changed. Use for "refactor", "clean up", "extract", "split this file", "remove duplication" or any change marked "No behavior change".
---

# Refactoring without changing behaviour

## 1. Pin the behaviour before touching it
- Find every caller (`grep` the name, check re-exports). Note inputs, outputs, side effects, errors.
- If the code isn't covered, write **characterization tests** against the current code: what it does
  now, including odd cases, not what it should do. Name odd ones plainly ("keeps duplicate tags as
  is today"). Commit these tests on their own first.
- For output-heavy code (prompts, generated text, serialized data), a snapshot recorded from the
  **original** code is fine, as long as it's small and reviewed.

## 2. Move in small steps
- One kind of move per commit: rename, extract function, move file, inline, delete dead code.
- Move code **verbatim** first, then clean it in a separate step, so the diff shows which is which.
- Run the tests after every step. A red test means the step changed behaviour: undo it rather than
  editing the test.

## 3. Prove it
- Existing tests pass unchanged (no edited assertions). New tests only add coverage.
- `git diff --stat` matches the plan; no unrelated edits.
- Public signatures and response shapes unchanged unless that was the point (then it isn't "no
  behaviour change").

## Smells worth fixing / not worth it
Worth it: the same logic in 2+ places, a function doing several jobs, deep nesting with an obvious
early return, a name that misleads. Not worth it: a different style that's equally clear, an
abstraction for a single use, reformatting files you aren't otherwise changing.

If you find a bug mid-refactor, **don't fix it in the refactor**. Pin it with a test that documents
today's behaviour, finish the refactor, and fix it as its own change.
