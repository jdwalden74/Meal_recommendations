---
name: design-doc
description: How to write a research report or design doc for this app (Phase 0 items such as R*, W0, G0, K0, O0), including the required "Questions for James" and ranked proposed TODO items. Use when asked to research, design, or plan a feature in writing.
---

# Research and design docs

Docs go in `docs/research/<topic>.md` or `docs/design/<feature>.md`. Docs-only: no code changes.
Look at `docs/design/recipes-and-cook-mode.md` and `docs/design/workout-tracker.md` as examples.

## Before writing

- Read the code the feature touches, so every claim about "what exists today" is true. Name files
  and fields.
- Read every **"Decisions (James, …)"** section in existing docs and the matching items in
  TODO.md, and follow them. Don't reopen a decision James already made.

## Structure

1. **Title + status line:** `_Written on <date>. Status: draft for James's review._`
2. **Summary:** 5–10 bullets with the recommendation up front.
3. **What exists today:** a table of the relevant code and data, and the gaps.
4. **The design / findings:** options as tables (option, how, pros, cons), then a clear
   **recommendation** for each choice.
5. **Cost** when anything is paid: per unit and per month, with the token or usage assumptions
   stated.
6. **Questions for James** (design docs, required):
   - **About 8 at most, most important first** (James, 2026-12-12). Decide small things yourself
     and list them as **stated defaults he can override** instead of asking.
   - Each question is numbered, has concrete options `(a) / (b) / (c)`, and a
     **Recommendation** with a one-line reason.
7. **Proposed TODO items (ranked):** a table with `# · Code · Plain name · Done when · Depends on`.
   Done-when must be testable. Keep each item under ~400 changed lines of code.
8. **Sources:** every external fact links to its source with the **date retrieved**.

## Honesty rules

- Separate facts from guesses: mark estimates as _(estimate)_ and anything you couldn't confirm
  as **(unverified)**.
- Prefer official docs and pricing pages. Don't overstate what an API or browser can do.
- Name items with plain names first and codes in brackets, e.g. "Cook mode timers (K2)".

## When James answers

Add a `## Decisions (James, <date>)` section just before the proposed items, one line per
question in his words, and update the related TODO.md items in the same PR.
