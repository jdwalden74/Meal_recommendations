# Setup guide: Anthropic API (Claude Haiku for the meal chat)

_Written by the nightly task on 2026-12-21 for James, alongside "Switch the chat to Claude Haiku"
(L2). The Claude provider is built and tested with a fake API, but it stays **off**: the chat keeps
using Gemini until you set the env vars below._

## What this unlocks

The meal chat (`/api/llm`) can run on **Claude Haiku 5.5** instead of Gemini, the model you picked
in the LLM research (decision 2026-12-11, `docs/research/llm-alternatives.md`). Nothing else in
the app uses it yet.

## At a glance

| | |
|---|---|
| Sign-up page | https://platform.claude.com/ (the Claude Console) |
| Cost | **Prepaid credits.** Claude Haiku 5.5 costs **$0.10 per million input tokens and $0.50 per million output tokens** for prompts up to 100k tokens (prompts over 100k cost 5× more; the chat's prompts are far smaller). A few dollars of credit goes a long way for one person testing. Credits expire one year after purchase and are non-refundable. |
| Time to get going | About 10 minutes. |
| Env vars | `ANTHROPIC_API_KEY` (the key) and `LLM_PROVIDER=anthropic` (switches the chat over). |
| Who can do this | Only James: it needs his own account and a payment card. The nightly task never signs up for anything. |

## What you'll need to do (checklist)

1. [ ] Create a Claude Console account.
2. [ ] Buy a small amount of credit (and decide on auto-reload: off is the safe default).
3. [ ] Create a Developer API key and copy it (it's shown only once).
4. [ ] Put `ANTHROPIC_API_KEY` in `.env.local` (and the deployed app's env settings when you're ready).
5. [ ] Set `LLM_PROVIDER=anthropic` to try it; remove it (or set `gemini`) to go back.
6. [ ] Send a chat message and check the reply (see "How to check it works").

## Step by step

### 1. Create the account

Go to https://platform.claude.com/ and sign in, or create an account. This is separate from a
Claude Pro subscription: API usage is billed from Console credits, not your Pro plan.

### 2. Buy credits

1. Open **Billing** (https://platform.claude.com/spending/billing). You need the Admin or Billing
   role, which you have on your own account.
2. Click **Buy credits**, enter an amount and confirm. Credits are available straight away.
3. **Auto-reload** (optional) is in the **Credit balance** section → **Set up auto-reload**. Leave it
   off while testing, so spending can never exceed what you bought.

### 3. Create the API key

1. Open **API keys** (https://platform.claude.com/keys/api-keys) and click **Create key**. If the
   dialog offers other ways to connect first, click **Somewhere else**.
2. Name it something like `meal-recommendations`. Choose an **Expires** setting (it can't be changed
   later), set **Linked account** to yourself, and keep the default workspace as the **Scope**. Don't
   pick **Organization** scope: the app doesn't send the extra workspace header that needs.
3. Copy the key (it starts with `sk-ant-`). **The Console shows it only once.** If you lose it,
   create a new one.

### 4. Add the env vars

In `.env.local` (never commit this file):

```bash
ANTHROPIC_API_KEY=sk-ant-...
LLM_PROVIDER=anthropic
```

| Variable | Read by | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | `lib/anthropicProvider.ts` | Required when `LLM_PROVIDER=anthropic`. Without it every chat request fails with "ANTHROPIC_API_KEY is not set." |
| `LLM_PROVIDER` | `lib/llm.ts` | `gemini` (default when unset) or `anthropic`. Any other value makes the chat fail with an error listing the valid names. |

The Claude model is fixed in code to `claude-haiku-5-5` (`LLM_MODEL` only affects Gemini). Gemini's
`LLM_TOKEN` can stay set; it's simply unused while `LLM_PROVIDER=anthropic`.

For the deployed app, add the same two variables in the host's environment settings and redeploy.
These two variables are new, so add them to `.env.example` and CLAUDE.md's env table too (the nightly
task isn't allowed to edit those files).

### 5. Turn it off again

Delete `LLM_PROVIDER` (or set it to `gemini`) and restart `npm run dev`. The key can stay.

## How to check it works

1. `npm run dev`, sign in, open the calendar's meal chat.
2. Ask something like "Plan dinner for tomorrow". A reply should appear and the meal should be
   added, the same as with Gemini.
3. In the Console, **Usage** should show a few hundred to a few thousand tokens for that request.
4. If the chat shows an error, the server log (`npm run dev` terminal) says why: `ANTHROPIC_API_KEY
   is not set.`, or `Anthropic API returned 401: …` (wrong key) or `… 400: …` (usually a credit
   balance that's too low; the message says so).

## Known limits

- The system prompt is still sent as the first user turn (the way the Gemini code does it), not in
  Claude's separate `system` field. It works; moving it is a possible later clean-up.
- A reply longer than 8,192 tokens is cut off without an error. A full week of 21 meals fits well
  within that.
- Claude has not yet been compared with Gemini on this app's prompts ("Provider comparison run",
  L6, in the LLM research doc).

## Sources

- Anthropic, "Claude Haiku 5.5" (model id and pricing) — https://anthropic.com/claude-haiku-5-5 — read 2026-12-21 (stored copy)
- Anthropic, "Get your Claude API key" — https://platform.claude.com/docs/en/get-api-key — read 2026-12-21
- Anthropic Help Center, "How do I pay for my API usage?" — https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-api-usage — read 2026-12-21
- Anthropic, "Streaming messages" (request headers, event format) — https://platform.claude.com/docs/en/build-with-claude/streaming — read 2026-12-21
- Anthropic, "API versions" (`anthropic-version: 2026-10-21`) — https://platform.claude.com/docs/en/api/versioning — read 2026-12-21

**Unverified:** the exact wording of errors for a low credit balance, and the Console's **Usage**
page name, weren't checked against the docs tonight.
