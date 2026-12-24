---
name: dependency-upgrade
description: Upgrade or remove npm / pip dependencies safely - one package per change, read the changelog for breaking changes, keep the lockfile consistent, and prove it with the full check suite. Use for security advisories, outdated packages, "bump X", or removing unused dependencies.
---

# Upgrading dependencies safely

## Before
- Why: a security advisory (`npm audit --omit=dev`, `pip-audit`), a needed feature, or removal of an
  unused package (prove unused: `grep` imports, config files, scripts, CLI use).
- Pick the **smallest version that fixes it** (patch > minor > major). A major bump is its own
  change and usually needs the owner's OK.
- Read the changelog / release notes between the two versions for breaking changes, deprecations
  and new peer requirements. Note what applies to this repo.

## Doing it
- One package (or one tightly coupled group, e.g. `react` + `react-dom`) per change.
- npm: `npm install <pkg>@<version>` (or `npm uninstall`), commit `package.json` and
  `package-lock.json` together, then `npm ci` from clean to prove the lock is consistent. Never edit
  the lockfile by hand; avoid `npm audit fix --force`.
- pip: change the pin in the requirements file; reinstall in a clean environment.
- Runtime vs. dev: build tools, test tools and types are dev dependencies.

## Proving it
- Full checks from a clean install: typecheck, lint, tests, build if it's cheap and works offline.
- Exercise the code that uses the package (its tests, or a focused new one if none exist).
- In the PR: old → new version, why, breaking changes checked and what was relevant, and the
  audit output before/after for security bumps.
