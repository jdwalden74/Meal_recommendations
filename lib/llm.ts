import { anthropicProvider } from "@/lib/anthropicProvider";
import { geminiProvider } from "@/lib/geminiProvider";

export type LlmMessage = {
  role: "user" | "model";
  content: string;
};

/** A chat model backend. `model` overrides the provider's default model. */
export interface LlmProvider {
  chat(messages: LlmMessage[], model?: string): Promise<string>;
  chatStream(messages: LlmMessage[], model?: string): AsyncGenerator<string>;
}

const DEFAULT_PROVIDER = "gemini";
const PROVIDERS = new Map<string, LlmProvider>([
  ["gemini", geminiProvider],
  ["anthropic", anthropicProvider],
]);

/** The provider named by the `LLM_PROVIDER` env var (default `gemini`). */
export function getLlmProvider(): LlmProvider {
  const name = process.env.LLM_PROVIDER ?? DEFAULT_PROVIDER;
  const provider = PROVIDERS.get(name);
  if (!provider) {
    throw new Error(`Unknown LLM_PROVIDER "${name}". Expected one of: ${[...PROVIDERS.keys()].join(", ")}.`);
  }
  return provider;
}

/** Send a chat-style prompt to the configured provider. Returns the reply as a plain string. */
export async function chat(messages: LlmMessage[], model?: string): Promise<string> {
  return getLlmProvider().chat(messages, model);
}

/** Stream a chat completion from the configured provider, yielding text chunks as they arrive. */
export async function* chatStream(messages: LlmMessage[], model?: string): AsyncGenerator<string> {
  yield* getLlmProvider().chatStream(messages, model);
}
