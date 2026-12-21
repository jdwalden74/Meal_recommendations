import type { LlmMessage, LlmProvider } from "@/lib/llm";

// Claude through the Messages API with plain fetch, no SDK (James, 2026-12-14).
// Off unless LLM_PROVIDER=anthropic, and it needs ANTHROPIC_API_KEY. See docs/setup/anthropic.md.

const MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2026-10-21";
const DEFAULT_MODEL = "claude-haiku-5-5";
// Room for a full week of <meal_action> blocks (21 meals) plus the reply text.
const MAX_REPLY_TOKENS = 8192;

// The fields this file reads from a stream event; other event types and fields are ignored.
type StreamEvent = {
  type: string;
  delta?: { type?: string; text?: string };
  error?: { message: string };
};

function toAnthropicMessages(messages: LlmMessage[]) {
  return messages.map((m) => ({
    role: m.role === "model" ? "assistant" : "user",
    content: m.content,
  }));
}

async function openStream(messages: LlmMessage[], model: string): Promise<ReadableStream<Uint8Array>> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.");

  const res = await fetch(MESSAGES_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": API_VERSION,
    },
    body: JSON.stringify({
      model,
      max_tokens: MAX_REPLY_TOKENS,
      messages: toAnthropicMessages(messages),
      stream: true,
    }),
  });
  if (!res.ok || !res.body) {
    throw new Error(`Anthropic API returned ${res.status}: ${await res.text()}`);
  }
  return res.body;
}

/** Parses server-sent events: each event is separated by a blank line and carries one `data:` line. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffered += decoder.decode(value, { stream: true });
    const events = buffered.split("\n\n");
    buffered = events.pop() ?? "";
    for (const event of events) {
      const data = event.split("\n").find((line) => line.startsWith("data:"));
      if (data) yield JSON.parse(data.slice("data:".length));
    }
  }
}

/**
 * Stream a chat completion, yielding text chunks as they arrive.
 */
async function* chatStream(messages: LlmMessage[], model: string = DEFAULT_MODEL): AsyncGenerator<string> {
  const body = await openStream(messages, model);
  for await (const event of readEvents(body)) {
    if (event.type === "error") throw new Error(`Anthropic stream error: ${event.error?.message}`);
    if (event.delta?.type === "text_delta" && event.delta.text) yield event.delta.text;
  }
}

/**
 * Send a chat-style prompt to Claude.
 * Returns the assistant's reply as a plain string.
 */
async function chat(messages: LlmMessage[], model: string = DEFAULT_MODEL): Promise<string> {
  let reply = "";
  for await (const text of chatStream(messages, model)) reply += text;
  return reply;
}

export const anthropicProvider: LlmProvider = { chat, chatStream };
