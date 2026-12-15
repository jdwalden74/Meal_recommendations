# Research: replacing Gemini (R2)

_Written by the nightly task, 2026-12-09. Sources were read 2026-12-08/09 (see the Sources list;
some pages were served from a cached copy and carry the retrieval date shown there). Anything
marked **(unverified)** could not be confirmed from an official page tonight. Anything marked
**(estimate)** is arithmetic from assumptions stated next to it._

> **Disclosure:** this report was written by Claude, an Anthropic model, and one of the options
> compared is Anthropic's API. The numbers come from each provider's own pricing page, but weigh
> the recommendation with that in mind.

**Short answer:** the app's LLM needs are small (one buffered chat call, a few thousand tokens in,
up to ~5k out). Several hosted models now cost about the same as today's Gemini 2.5 Flash-Lite.
The best swap is **Claude Haiku 5.5** (≈$1/month for James alone, schema-constrained JSON output),
with **Mistral Small 4** as the cheap open-weight alternative. Self-hosting on a Mac works well
**for development** but is too slow and too fragile to serve the deployed app, mainly because a
full-week plan won't finish inside the route's 25-second timeout on typical Mac hardware.

---

## 1. What the app needs from the LLM today

| Need | Where | What it is today |
|---|---|---|
| Client | `lib/llm.ts` | `@google/generative-ai` SDK, two functions: `chat()` and `chatStream()`. Model from `LLM_MODEL`, default `gemini-2.5-flash-lite`. Key in `LLM_TOKEN`. |
| Callers | `app/api/llm/route.ts:442` (`chatStream`), `scripts/test-llm.ts` (`chat`) | Only one production caller. `app/api/chat/route.ts` does **not** call the LLM; it only stores history. |
| "Streaming" | `app/api/llm/route.ts:433-481` | The route **buffers the whole reply** server-side, then sends it as a single chunk (so it can parse actions and set the `X-Meal-Actions-Count` header). The user never sees tokens stream in. **So token streaming is not a real requirement today**; total generation time is what matters. |
| Timeout | `app/api/llm/route.ts:447` | Hard 25 s `Promise.race`. On timeout the user gets "I'm taking too long to respond". |
| System prompt | `buildSystemPrompt()` | Sent as the first **user** message followed by a canned **model** reply (Gemini-style; there's no separate system field in use). Contains: date rules, hard constraints (allergies), the `<meal_action>` schema, preferences, a summary of the next ~14 days of plans, up to 8 ML-recommended foods, history rules. Roughly 2–4k tokens depending on how full the plan is **(estimate)**. |
| History | same route | Last 10 chat messages, long/meal-heavy assistant messages filtered out, each prefixed with its date, then a fixed "END OF CONVERSATION HISTORY" user/model pair. |
| Structured output | `ACTION_SCHEMA` + `parseAndValidateMealActions()` | Free text, then one `<meal_action>{json}</meal_action>` block per meal slot (`set_meal` with a full `Meal` incl. nutrition, or `clear_meal`). Up to **21 blocks** for a full week. Blocks are regex-extracted, `JSON.parse`d and checked by `isValidLlmAction`; bad ones are dropped with a warning. |
| Output size | (estimate) | A chat answer is a few hundred tokens. A full week is ~21 × 150–200 tokens ≈ **3.5–4.5k output tokens**. |
| Existing evals | `scripts/structural_accuracy.py`, `scripts/bench-llm.mjs`, `scripts/robustness_tests.py`, `scripts/constraint_satisfaction.py` | Run against a live local server. They can be reused unchanged to compare providers, since they only look at `/api/llm`. |

**Usage assumptions used for cost below (estimate):** ~4,000 input + ~1,500 output tokens per
request (a mix of chats and plan requests).
Scenario A: James alone, ~20 requests/day ≈ 600/month.
Scenario B: a small group, 50 users × 5/day ≈ 7,500/month.

---

## 2. Hosted options compared

Prices are list prices in USD per million tokens (MTok), standard (non-batch) tier.

| Provider / model | Input $/MTok | Output $/MTok | Free tier | Structured output | Cost / request (est.) | Scenario A / month (est.) | Scenario B / month (est.) |
|---|---|---|---|---|---|---|---|
| **Gemini 2.5 Flash-Lite** (today) | 0.10 | 0.40 | Yes (free-tier data **is used to improve Google's products**) | JSON schema (not used today) | $0.0010 | **$0.60** (or $0 on free tier) | $7.50 |
| Gemini 3.1 Flash-Lite (newest Flash-Lite) | 0.25 | 1.50 | Yes (same data caveat) | JSON schema | $0.0033 | $1.95 | $24 |
| **Claude Haiku 5.5** (released 2026-10-07) | 0.10 (prompts ≤100k tok) | 0.50 | **No.** $5 minimum credit purchase | **Constrained decoding** to a JSON schema (`output_config.format`), works with streaming | $0.0015 ¹ | **$0.90** | $11 |
| Claude Sonnet 5.5 | 2.00 | 10.00 | No | Same | $0.030 ¹ | $18 | $224 |
| OpenAI GPT-5.4 mini | 0.75 | 4.50 | No **(unverified)** | Structured outputs (JSON schema) | $0.0098 | $5.85 | $73 |
| OpenAI GPT-5.4 nano | 0.20 | 1.25 | No **(unverified)** | Structured outputs | $0.0027 | $1.60 | $20 |
| **Mistral Small 4** (open weights, Apache 2.0) | 0.15 | 0.60 | Free "Experiment" plan exists **(unverified: pricing page did not load tonight)** | Structured outputs | $0.0015 | **$0.90** | $11 |
| Groq — gpt-oss-20b (open weights) | 0.17 | 0.36 | Developer plan with rate limits **(unverified whether free)** | Not stated on the models page **(unverified)** | $0.0012 | $0.73 | $9 |
| Groq — gpt-oss-120b (open weights) | 0.33 | 0.71 | same | same | $0.0024 | $1.43 | $18 |

¹ Claude 4.7-and-later models use a tokenizer that produces **~30% more tokens for the same text**
(per Anthropic's pricing page); the Claude rows include that 1.3× factor.

Notes:
- **GPT-5.4 nano and GPT-5 mini are marked deprecated** on OpenAI's model pages, so they're not
  good long-term picks. GPT-5.4 mini is current but ~6–10× the cost of the cheap tier.
- Prompt caching would cut input cost further on every provider (the system prompt is the same
  within a session), but at these volumes it saves cents, not dollars. Not worth the complexity yet.
- **Latency:** no provider publishes a comparable tokens/sec number for these models, so this is
  **unverified**. Groq publishes ~1,000 tok/s for gpt-oss-20b and ~500 tok/s for 120b (its own
  claim). Anthropic calls Haiku 5.5 its fastest model at standard speed (customer anecdotes: ~half
  Haiku 4.5's latency). Measure, don't trust: `scripts/bench-llm.mjs` already does this.
- **Reliability of the `<meal_action>` format:** no public benchmark measures this exact contract.
  Small models generally follow a "JSON inside tags" format well, but the reliable fix is to stop
  relying on the model's discipline at all (next section).

### 2.1 Structured output: the bigger win than the provider

Every serious option above (Claude, OpenAI, Mistral, Gemini, Ollama locally) can now constrain
the reply to a JSON schema. Because the route **already buffers the whole reply**, the app can
switch from "prose + `<meal_action>` tags" to one schema-checked object without changing the UX:

```ts
// proposed response schema (sketch)
type LlmReply = {
  reply: string;           // the text shown in the chat
  actions: LlmAction[];    // set_meal / clear_meal, same shapes as lib/interfaces.ts today
};
```

- With constrained decoding (Claude's `output_config.format`, OpenAI's `response_format`
  `json_schema`, Ollama's `format`), malformed JSON and missing fields mostly disappear. Claude's
  docs list the exceptions: refusals, hitting `max_tokens` (incomplete output), and enum casing
  differences, so `isValidLlmAction` should stay as a second check.
- Keep the old `<meal_action>` parser as a fallback for providers or models without schema support.
- Caveat (Claude docs): only a subset of JSON Schema is enforced (e.g. `minimum` is dropped), so
  "nutrition ≥ 0" still needs the existing validator. The first request with a new schema is
  slower (grammar compile, cached 24 h).

---

## 3. Self-hosting an open-weight model

### 3.1 What runs where

| Option | What it is | Notes |
|---|---|---|
| **Ollama** | Easiest. `ollama pull <model>`, serves on `localhost:11434`. | Has an **OpenAI-compatible** `/v1/chat/completions` (streaming, JSON mode) plus a native API whose `format` field takes a **JSON schema**. Ollama docs recommend also describing the schema in the prompt and using temperature 0. Models unload after 5 min idle by default (`OLLAMA_KEEP_ALIVE`), so the first request after a pause pays a load delay. |
| llama.cpp (`llama-server`) | What Ollama is built on; more knobs. | Also OpenAI-compatible; supports grammar/JSON-schema constrained output **(unverified tonight; well known but not re-checked)**. |
| LM Studio | GUI app with a local OpenAI-compatible server. | Fine for trying models by hand **(unverified details)**. |

### 3.2 Which models are good enough

The task needs: follow a long system prompt, respect allergy constraints, produce up to 21
well-formed meal objects with plausible macros. That's a mid-size-model job.

| Model | Download / memory | Fits on | Assessment |
|---|---|---|---|
| **gpt-oss-20b** (OpenAI, Apache 2.0, MoE) | 14 GB download; Ollama says it runs in **≥16 GB** of memory | 16 GB+ Apple Silicon Mac, or a 16 GB+ GPU | Best fit for a Mac. Same model Groq hosts, so "dev local / prod Groq" keeps behavior identical. |
| gpt-oss-120b | 65 GB; one 80 GB GPU | 96–128 GB Mac Studio / big server | Overkill for this app. |
| Mistral Small 4 (Apache 2.0, 119B total / 6.5B active MoE) | Roughly 60–70 GB at 4-bit **(estimate from parameter count)** | 96 GB+ Mac | Same model as the hosted Mistral option, but too big for most Macs. |
| ~7–8B dense models (Llama/Qwen class) | ~4–5 GB at 4-bit | Any 8 GB+ Mac | Probably fine for single meals; full-week, allergy-respecting plans are where small models tend to slip **(unverified for this app — measure with `scripts/structural_accuracy.py` and `scripts/constraint_satisfaction.py`)**. |

### 3.3 Speed: the real blocker

Token generation speed on Apple Silicon scales with **memory bandwidth**. llama.cpp's own
benchmark thread (7B model, 4-bit, text generation):

| Chip | Bandwidth | tok/s | Full-week plan (~4,000 tokens) at that speed (estimate) |
|---|---|---|---|
| M1 (base) | 68 GB/s | ~14 | ~4.8 min |
| M2 Pro | 200 GB/s | ~39 | ~1.7 min |
| M4 Pro | 273 GB/s | ~51 | ~1.3 min |
| M4 Max | 546 GB/s | ~83 | ~48 s |

gpt-oss-20b has ~3.6B active parameters per token, so it should land in the same ballpark as a
7B dense model **(estimate)**. Either way: **a full-week plan exceeds the route's 25 s timeout on
every Mac listed.** Single meals or short chats (~300 tokens) finish in 4–20 s. Local use needs a
longer timeout in dev (an env var), or real streaming to the client.

### 3.4 How the deployed app would reach a home machine

- Ollama binds to `127.0.0.1:11434` by default; `OLLAMA_HOST=0.0.0.0` opens it to the network.
  Ollama's FAQ describes no built-in authentication, so **never expose port 11434 directly to the
  internet**: anyone could use (and tie up) the machine.
- **Cloudflare Tunnel** can publish it without opening router ports. "Quick tunnels" are free and
  need no account but are for testing only (random hostname each time, no uptime guarantee, no
  Server-Sent Events). A production setup needs a named tunnel (stable hostname, needs a domain on
  Cloudflare **(unverified)**) plus an auth layer in front (e.g. Cloudflare Access service tokens
  **(unverified details)**), with the app sending that token.
- Uptime: the app's chat is down whenever the Mac sleeps, reboots, updates, or the home internet
  drops. Requests queue behind each other (one GPU), so two users at once double the wait.
- Security: the prompt contains user preferences, allergies and meal plans. Sending them to a home
  machine through a tunnel is fine for James's own data; for other users it means James is running
  their data processor, with no logs or access controls by default.

### 3.5 "Dev uses local, prod uses hosted"

This is the sensible way to use self-hosting here:
- `LLM_PROVIDER=ollama` + `LLM_BASE_URL=http://localhost:11434/v1` + `LLM_MODEL=gpt-oss:20b`
  locally, and a longer `LLM_TIMEOUT_MS` (e.g. 120000) in dev only.
- Production uses a hosted provider (`LLM_PROVIDER=anthropic` or `mistral`).
- Using **gpt-oss-20b on Groq in prod** would keep the exact same model in both places, which is
  the only way to make local results predict production. With Haiku in prod, local dev is "close
  enough" for UI work but evals must run against the prod model.
- Ollama's OpenAI-compatible endpoint means one "OpenAI-compatible" adapter covers Ollama, Groq,
  Mistral (has an OpenAI-style chat API **(unverified)**) and OpenAI itself.

---

## 4. Recommendation

1. **Production: Claude Haiku 5.5.** Same price tier as today's Gemini (≈$1/month for James;
   ≈$11/month at 50 active users, estimate), schema-constrained output, current model (not
   deprecated). Downsides: no free tier ($5 minimum prepaid credit), and its pricing jumps 5× for
   prompts over 100k tokens (this app uses ~4k, so not a concern).
   - **If staying at $0 matters most:** keeping Gemini 2.5 Flash-Lite on the free tier is still
     the cheapest option, but free-tier prompts (which include allergies and meal plans) are used
     to improve Google's products.
   - **If an open-weight model matters:** Mistral Small 4 is the same price as Haiku and
     Apache-licensed; gpt-oss-20b on Groq is slightly cheaper and runs identically on a 16 GB Mac.
2. **Switch the output contract to a JSON schema** (`{ reply, actions }`) regardless of provider.
   This is the change most likely to improve reliability, and it's possible because the route
   already buffers the reply.
3. **Local development: Ollama + gpt-oss-20b** through the same provider interface, with a longer
   dev-only timeout. Don't serve production from a home machine.
4. Decide by measurement: run `scripts/structural_accuracy.py`, `scripts/constraint_satisfaction.py`
   and `scripts/bench-llm.mjs` against each candidate before switching the default.

### Questions for James

1. **Paid vs. free:** are you OK prepaying $5 of Anthropic credit (or similar) to leave Gemini's
   free tier? Options: (a) switch to Haiku 5.5 (recommended); (b) stay on Gemini free tier;
   (c) Gemini paid tier (stops Google using the data, ~$0.60/month for you).
2. **Open weights:** does it matter that the prod model could also run on your own hardware?
   Options: (a) no, pick on quality/cost (recommended → Haiku); (b) yes → Mistral Small 4 or
   gpt-oss on Groq.
3. **Which Mac / server** would run local models, and how much memory does it have? (≥16 GB is
   needed for gpt-oss-20b.)
4. **New runtime dependency:** for the Claude adapter, use plain `fetch` against the Messages API
   (no new dependency; recommended, like B5's Resend plan) or add the official `@anthropic-ai/sdk`?

---

## 5. Migration steps and proposed TODO items (ranked)

L1 (provider abstraction, already in TODO.md) comes first. The rest replace the placeholder
**L2 · Implement the provider chosen in R2**.

| Rank | Plain name (code) | Done when | Depends on |
|---|---|---|---|
| 1 | **Anthropic API setup guide (SG3)** | `docs/setup/anthropic.md`: create account, buy $5 credit, create key, set `ANTHROPIC_API_KEY` in `.env.local` and the host, spending limit, how to verify with one request. | — |
| 2 | **Claude provider adapter (L2)** | `AnthropicProvider` implementing L1's `LlmProvider` with plain `fetch` (or the SDK if approved, Q4); selected by `LLM_PROVIDER=anthropic`; system prompt sent in the `system` field instead of a fake user turn; tests with `fetch` mocked (success, non-200, timeout, `max_tokens` stop). Gemini stays the default. | L1, SG3 (for manual verification only) |
| 3 | **JSON-schema reply contract (L3)** | Providers that support it return `{ reply, actions }` constrained to a schema built from `LlmAction`; the route uses it when available and falls back to the `<meal_action>` parser otherwise; `isValidLlmAction` still runs on every action; tests for both paths. | L2, T3 |
| 4 | **Configurable LLM timeout and max tokens (L4)** | `LLM_TIMEOUT_MS` (default 25000, unchanged behavior) and a per-provider `max_tokens` large enough for a 21-meal week; test that the timeout value is honored. | L1 |
| 5 | **OpenAI-compatible adapter for Ollama/Groq/Mistral (L5)** | One adapter for `/v1/chat/completions` with `LLM_BASE_URL`; works with local Ollama (`gpt-oss:20b`); docs in `docs/setup/ollama.md` for running it on a Mac; tests with `fetch` mocked. | L1 |
| 6 | **Provider comparison run (L6)** | James runs the existing `scripts/structural_accuracy.py`, `constraint_satisfaction.py` and `bench-llm.mjs` against Gemini and the new provider and records results in `docs/research/llm-alternatives.md`; switch the default only if accuracy ≥ today's. (Needs real keys, so it's a `[james]` item, or the nightly run only prepares a script.) | L2 (and L3 to compare both contracts) |
| 7 | **Real streaming to the chat UI (L7)** | Optional: stream `reply` text to the client while actions are parsed at the end (e.g. actions count sent as a trailer/final event instead of a header). Only worth it if long local/hosted generations feel slow. | L3 |

---

## Sources

- Anthropic, "Pricing" (Claude Platform docs) — https://platform.claude.com/docs/en/about-claude/pricing — read 2026-12-09
- Anthropic, "Structured outputs" — https://platform.claude.com/docs/en/build-with-claude/structured-outputs — read 2026-12-09
- Anthropic, "Introducing Claude Haiku 5.5" — https://www.anthropic.com/claude-haiku-5-5 — cached copy retrieved 2026-12-08
- Google, "Gemini Developer API pricing" — https://ai.google.dev/gemini-api/docs/pricing — read 2026-12-09
- OpenAI, "GPT-5.4 mini" model page — https://developers.openai.com/api/docs/models/gpt-5.4-mini — cached copy retrieved 2026-12-08
- OpenAI, "GPT-5.4 nano" model page — https://developers.openai.com/api/docs/models/gpt-5.4-nano — cached copy retrieved 2026-12-08
- OpenAI, "GPT-5 mini" model page — https://developers.openai.com/api/docs/models/gpt-5-mini — cached copy retrieved 2026-12-09
- Mistral, "Mistral Small 4" model page — https://docs.mistral.ai/models/mistral-small-4-0-26-03 — cached copy retrieved 2026-12-08 (the general pricing page https://docs.mistral.ai/inference/pricing could not be loaded tonight)
- Groq, "Supported Models" — https://console.groq.com/docs/models — cached copy retrieved 2026-12-08
- Ollama, "Structured Outputs" — https://docs.ollama.com/capabilities/structured-outputs — read 2026-12-09
- Ollama, "OpenAI compatibility" — https://docs.ollama.com/api/openai-compatibility — read 2026-12-09
- Ollama, "FAQ" — https://docs.ollama.com/faq — cached copy retrieved 2026-10-27
- Ollama library, "gpt-oss" — https://ollama.com/library/gpt-oss — cached copy retrieved 2026-12-08
- llama.cpp, "Performance of llama.cpp on Apple Silicon M-series" (Discussion #4167) — https://github.com/ggml-org/llama.cpp/discussions/4167 — cached copy retrieved 2026-11-12
- Cloudflare, "Quick Tunnels" — https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/ — read 2026-12-09

---

## Decisions (James, 2026-12-11)

1. **Provider: (a) Claude Haiku.** (Until 2026-12-14 the nightly task wasn't allowed to start it;
   see 5.)
2. **Open weights: (a).** Pick on quality and cost. It doesn't need to run on his own hardware.
3. **Local Mac:** probably 16 GB; James to confirm.
4. **SDK vs. plain `fetch`:** plain `fetch` (James, 2026-12-14).
5. **Who builds it (James, 2026-12-14):** the nightly task may build L2 once L1 is merged, off by
   default until the Anthropic key exists.
