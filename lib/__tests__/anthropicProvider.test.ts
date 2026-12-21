import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anthropicProvider } from "@/lib/anthropicProvider";
import type { LlmMessage } from "@/lib/llm";

// fetch is mocked: no request ever reaches Anthropic.

const fetchMock = vi.fn();

const conversation: LlmMessage[] = [
  { role: "user", content: "system prompt" },
  { role: "model", content: "Understood!" },
  { role: "user", content: "plan dinner" },
];

function sse(type: string, data: object) {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
}

const textDelta = (text: string) => sse("content_block_delta", { index: 0, delta: { type: "text_delta", text } });

/** A 200 response whose body arrives in exactly these pieces. */
function streamResponse(...pieces: string[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(encoder.encode(piece));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

async function collect(stream: AsyncGenerator<string>) {
  const received: string[] = [];
  for await (const text of stream) received.push(text);
  return received;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("anthropicProvider.chatStream", () => {
  it("posts the conversation to the Messages API as a stream, with model turns as assistant turns", async () => {
    fetchMock.mockResolvedValue(streamResponse(sse("message_stop", {})));

    await collect(anthropicProvider.chatStream(conversation));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "content-type": "application/json",
      "x-api-key": "test-key",
      "anthropic-version": "2026-10-21",
    });
    expect(JSON.parse(init.body)).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 8192,
      stream: true,
      messages: [
        { role: "user", content: "system prompt" },
        { role: "assistant", content: "Understood!" },
        { role: "user", content: "plan dinner" },
      ],
    });
  });

  it("uses the model it is given", async () => {
    fetchMock.mockResolvedValue(streamResponse(sse("message_stop", {})));
    await collect(anthropicProvider.chatStream(conversation, "claude-sonnet-5-5"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe("claude-sonnet-5-5");
  });

  it("yields only the text deltas, in order, ignoring other events", async () => {
    fetchMock.mockResolvedValue(
      streamResponse(
        sse("message_start", { message: { content: [] } }),
        sse("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
        sse("ping", {}),
        textDelta("Hel"),
        textDelta("lo"),
        sse("content_block_stop", { index: 0 }),
        sse("message_delta", { delta: { stop_reason: "end_turn" } }),
        sse("message_stop", {}),
      )
    );

    await expect(collect(anthropicProvider.chatStream(conversation))).resolves.toEqual(["Hel", "lo"]);
  });

  it("reassembles events split across network chunks", async () => {
    const event = textDelta("Pasta 🍝");
    const bytes = new TextEncoder().encode(event);
    const cut = bytes.length - 3; // inside the emoji's UTF-8 bytes
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      },
    });
    fetchMock.mockResolvedValue(new Response(body, { status: 200 }));

    await expect(collect(anthropicProvider.chatStream(conversation))).resolves.toEqual(["Pasta 🍝"]);
  });

  it("throws on an error event in the stream", async () => {
    fetchMock.mockResolvedValue(
      streamResponse(textDelta("Hi"), sse("error", { error: { type: "overloaded_error", message: "Overloaded" } }))
    );
    await expect(collect(anthropicProvider.chatStream(conversation))).rejects.toThrow(
      "Anthropic stream error: Overloaded"
    );
  });

  it("throws with the status and body when the API rejects the request", async () => {
    fetchMock.mockResolvedValue(new Response('{"type":"error"}', { status: 401 }));
    await expect(collect(anthropicProvider.chatStream(conversation))).rejects.toThrow(
      'Anthropic API returned 401: {"type":"error"}'
    );
  });

  it("throws without calling the API when ANTHROPIC_API_KEY is not set", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    await expect(collect(anthropicProvider.chatStream(conversation))).rejects.toThrow("ANTHROPIC_API_KEY is not set.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("anthropicProvider.chat", () => {
  it("returns the streamed text joined into one reply", async () => {
    fetchMock.mockResolvedValue(streamResponse(textDelta("Pasta "), textDelta("tonight."), sse("message_stop", {})));
    await expect(anthropicProvider.chat(conversation)).resolves.toBe("Pasta tonight.");
  });
});
