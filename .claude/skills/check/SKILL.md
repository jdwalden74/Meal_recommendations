---
name: check
description: Run every project check (typecheck, lint, tests, and pytest for the ML service when it has tests) and summarize the results. Use before committing, before opening a PR, or when asked to "check", "run the tests" or "make sure it passes".
---

# Run the project checks

Run these from the repo root, in this order, and keep each one's real output:

1. `npm ci` only if `node_modules` is missing or `package-lock.json` changed since it was installed.
2. `npx tsc --noEmit`
3. `npm run lint` (0 errors is the bar; warnings already on `main` don't count against a change,
   but don't add new ones in changed files: check with `npx eslint <changed files>`)
4. `npm test`
5. `pytest ml/tests`, only if `ml/tests/` exists (install first with
   `pip install -r ml/requirements.txt -r ml/requirements-dev.txt` if pytest or the packages are
   missing).

## Report

A short table: one row per check with ✅/❌ and the key number (exit code, errors/warnings,
tests passed/failed). Under it, for each failing check, the relevant ~10–30 lines of real output
and one sentence on the likely cause.

For a PR body, give each check's last ~30 lines in a collapsed block:

```
<details><summary>npm test</summary>

    (last ~30 lines of real output)

</details>
```

## When something fails

- **In an interactive session:** report first, then **offer** to fix it. Don't change code until
  the person says yes.
- **In the nightly run:** follow the nightly task's own retry limits (at most 3 fix attempts per
  failing check, then stop and open the PR as a draft).
- Never "fix" a failure by deleting, skipping, `.only`-ing or loosening a test.
