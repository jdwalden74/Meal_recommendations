import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LlmMessage } from "@/lib/llm";

// The Gemini SDK is mocked: no request ever leaves the test.

const gemini = vi.hoisted(() => ({
  getGenerativeModel: vi.fn(),
  startChat: vi.fn(),
  sendMessage: vi.fn(),
  sendMessageStream: vi.fn(),
}));

vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: function GoogleGenerativeAI() {
    return { getGenerativeModel: gemini.getGenerativeModel };
  },
}));

import { chat, chatStream } from "@/lib/llm";

const DEFAULT_MODEL = "gemini-2.5-flash-lite";

const conversation: LlmMessage[] = [
  { role: "user", content: "system prompt" },
  { role: "model", content: "Understood!" },
  { role: "user", content: "plan dinner" },
];

const expectedHistory = [
  { role: "user", parts: [{ text: "system prompt" }] },
  { role: "model", parts: [{ text: "Understood!" }] },
];

beforeEach(() => {
  vi.clearAllMocks();
  gemini.getGenerativeModel.mockReturnValue({ startChat: gemini.startChat });
  gemini.startChat.mockReturnValue({
    sendMessage: gemini.sendMessage,
    sendMessageStream: gemini.sendMessageStream,
  });
});

describe("chat", () => {
  it("sends earlier messages as history and the last one as the prompt", async () => {
    gemini.sendMessage.mockResolvedValue({ response: { text: () => "Pasta." } });

    await expect(chat(conversation)).resolves.toBe("Pasta.");

    expect(gemini.getGenerativeModel).toHaveBeenCalledWith({ model: DEFAULT_MODEL });
    expect(gemini.startChat).toHaveBeenCalledWith({ history: expectedHistory });
    expect(gemini.sendMessage).toHaveBeenCalledWith("plan dinner");
  });

  it("uses the model it is given", async () => {
    gemini.sendMessage.mockResolvedValue({ response: { text: () => "" } });
    await chat(conversation, "gemini-pro");
    expect(gemini.getGenerativeModel).toHaveBeenCalledWith({ model: "gemini-pro" });
  });
});

describe("chatStream", () => {
  async function* chunks(...texts: string[]) {
    for (const text of texts) yield { text: () => text };
  }

  it("yields each non-empty chunk in order", async () => {
    gemini.sendMessageStream.mockResolvedValue({ stream: chunks("Hel", "", "lo") });

    const received: string[] = [];
    for await (const text of chatStream(conversation)) received.push(text);

    expect(received).toEqual(["Hel", "lo"]);
    expect(gemini.getGenerativeModel).toHaveBeenCalledWith({ model: DEFAULT_MODEL });
    expect(gemini.startChat).toHaveBeenCalledWith({ history: expectedHistory });
    expect(gemini.sendMessageStream).toHaveBeenCalledWith("plan dinner");
  });
});
