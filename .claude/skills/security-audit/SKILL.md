---
name: security-audit
description: A practical security review of a web app change or codebase (Next.js / Node / MongoDB / Python APIs) - authorization, input validation, injection, secrets, uploads, dependencies - and how to fix a finding with a regression test. Use when reviewing or hardening code for security, when asked for a security pass, or when picking security improvement work.
---

# Security audit

Think like an attacker who is a **signed-in user of the app**: most real holes are one user reaching
another user's data or making the server do something it shouldn't.

## Checklist (in order of how often it bites)
1. **Authorization on every route/action.** Each handler gets the user from the session itself (never
   from the body/query), returns 401 without one, and every read/write is filtered by that user's id,
   including updates and deletes by `_id` (`{ _id, userId }`, not `{ _id }`).
2. **Input validation at the boundary.** Body/query/params validated for type, length and range before
   use; unknown fields dropped; IDs checked for shape (e.g. `ObjectId.isValid`) before querying.
3. **NoSQL / query injection.** User input never becomes a query object: `{ name: req.body.name }`
   with `name = { "$ne": null }` matches everything. Require strings/numbers explicitly. No `$where`,
   no building regexes from raw input (escape it, cap length).
4. **Mass assignment.** Never spread the request body into a DB update (`$set: body`); pick fields.
5. **Output and rendering.** No `dangerouslySetInnerHTML` with user or LLM text; LLM output is
   untrusted input too (validate actions it proposes before applying them).
6. **Uploads.** Allow-list MIME types, cap size, derive the stored extension from the checked type,
   never from the client's file name; no SVG/HTML served from your origin.
7. **Secrets.** None in code, tests, logs, error messages or client bundles (`NEXT_PUBLIC_*` is
   public). Errors returned to clients don't leak stack traces or internals.
8. **Server-side requests.** Fetching a URL from user input needs an allow-list (SSRF); every outbound
   `fetch` has a timeout.
9. **Abuse limits.** Expensive endpoints (LLM, generation, email) have per-user caps.
10. **Dependencies.** `npm audit --omit=dev` (runtime only); fix high/critical with the smallest
    non-breaking bump, one package per change (see `dependency-upgrade`).

## Rating a finding
- **Critical:** another user's data readable/writable, auth bypass, secret exposed. Fix first.
- **High:** injection or upload path that works with a crafted request; missing cap on a paid API.
- **Medium:** missing validation with limited impact, verbose errors.
- **Low:** hardening (headers, tighter limits).
Say how it's exploited in one or two sentences. If you can't describe a concrete request that
exploits it, it's hardening, not a vulnerability.

## Fixing
- Write the **failing test first**, as the attacker's request (e.g. user B's session asking for user
  A's record → expect 404, and the data layer called with B's id).
- Fix at the boundary with the repo's existing validation helpers; don't invent a new framework.
- Keep the fix small; list related hardening as follow-ups instead of bundling it.
- Leave for the owner (don't merge unattended): changes to auth/session config, middleware, CORS or
  CSP policy, anything that could lock users out.
