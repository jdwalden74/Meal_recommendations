---
name: adr
description: Write a short Architecture Decision Record capturing a technical decision, the options considered and the consequences, so later readers (people or agents) know why the code is the way it is. Use when a change makes or relies on a lasting technical choice (a library, data model, protocol, storage, or pattern), or when asked to "document the decision".
---

# Architecture Decision Records

ADRs live in `docs/adr/NNNN-<kebab-title>.md`, numbered in order, never renumbered. One decision per
record; keep it under a page. Decisions the owner hasn't made yet stay in design docs as questions,
not ADRs.

## Template
```
# NNNN. <Decision, as a statement>

_Date: YYYY-MM-DD. Status: accepted | superseded by NNNN | proposed._

## Context
What forces the decision: the problem, constraints (cost, scale, team, deadlines), and what exists.

## Options
| Option | Pros | Cons |
|---|---|---|

## Decision
What we chose, in one or two sentences, and who decided (e.g. "James, 2026-12-12").

## Consequences
What gets easier, what gets harder, what we must now do (migrations, follow-up work), and when to
revisit.
```

## Rules
- Record the **why** and the rejected options; the code already shows the what.
- Link the PR, design doc or discussion it came from.
- When a decision changes, write a new ADR and mark the old one superseded; don't rewrite history.
