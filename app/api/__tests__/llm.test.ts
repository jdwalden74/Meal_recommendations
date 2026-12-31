import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  data,
  expectNoDataAccess,
  getRequest,
  jsonRequest,
  rawRequest,
  setSession,
  signInAs,
  signedOutSessions,
} from "./routeTestUtils";

const llm = vi.hoisted(() => ({ chatStream: vi.fn(), getRecommendations: vi.fn() }));

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);
vi.mock("@/lib/llm", () => ({ chatStream: llm.chatStream }));
vi.mock("@/lib/ml", () => ({ getRecommendations: llm.getRecommendations }));

import * as llmRoute from "@/app/api/llm/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

function expectNoLlmCalls() {
  expect(llm.chatStream).not.toHaveBeenCalled();
  expect(llm.getRecommendations).not.toHaveBeenCalled();
}

// ─── /api/llm ─────────────────────────────────────────────────────────────────

describe("llm: no session → 401", () => {
  for (const [label, session] of signedOutSessions) {
    it(`POST with ${label}`, async () => {
      setSession(session);
      const res = await llmRoute.POST(jsonRequest("/api/llm", "POST", { message: "plan my week" }));
      expect(res.status).toBe(401);
      expectNoDataAccess();
      expectNoLlmCalls();
    });

    it(`GET with ${label}`, async () => {
      setSession(session);
      const res = await llmRoute.GET(getRequest("/api/llm"));
      expect(res.status).toBe(401);
      expectNoDataAccess();
    });
  }
});

describe("llm: POST invalid body → 400", () => {
  const bodies: [string, string][] = [
    ["malformed JSON", "{not json"],
    ["JSON null", "null"],
    ["missing message", "{}"],
    ["empty message", JSON.stringify({ message: "" })],
    ["blank message", JSON.stringify({ message: "   " })],
    ["numeric message", JSON.stringify({ message: 5 })],
    ["array message", JSON.stringify({ message: ["hi"] })],
  ];
  for (const [label, text] of bodies) {
    it(label, async () => {
      const res = await llmRoute.POST(rawRequest("/api/llm", "POST", text));
      expect(res.status).toBe(400);
      expectNoDataAccess();
      expectNoLlmCalls();
    });
  }
});

describe("llm: GET reads the signed-in user's history", () => {
  it("passes the session user id and limit", async () => {
    const res = await llmRoute.GET(getRequest("/api/llm?limit=20"));
    expect(res.status).toBe(200);
    expect(data.chat.getHistory).toHaveBeenCalledWith("user@example.com", 20);
  });
});

describe("llm: GET limit", () => {
  it("defaults to the last 50 messages", async () => {
    await llmRoute.GET(getRequest("/api/llm"));
    expect(data.chat.getHistory).toHaveBeenCalledWith("user@example.com", 50);
  });

  it("returns 500 when the data layer fails", async () => {
    data.chat.getHistory.mockRejectedValueOnce(new Error("db down"));
    const res = await llmRoute.GET(getRequest("/api/llm"));
    expect(res.status).toBe(500);
  });
});

// ─── POST /api/llm happy path ─────────────────────────────────────────────────

const TODAY = "2026-12-16"; // a Wednesday
const LLM_TIMEOUT_MS = 25_000;

const preferences = {
  userId: "user@example.com",
  dietaryRestrictions: ["vegetarian"],
  allergies: ["peanuts"],
  dislikedIngredients: ["olives"],
  cuisinePreferences: ["Italian"],
  caloricTarget: 2000,
  budgetPerWeek: 80,
  maxCookTimeMinutes: 30,
  updatedAt: new Date(),
};

const oats = {
  id: "m1",
  name: "Oats",
  type: "breakfast",
  nutrition: { calories: 300, protein: 10, carbs: 50, fat: 5 },
};

const currentPlan = {
  userId: "user@example.com",
  weekStartDate: "2026-12-14",
  days: [
    { date: "2026-12-17", status: "none", meals: [] },
    { date: "2026-12-16", status: "planned", meals: [oats] },
    { date: "2026-12-15", status: "planned", meals: [oats] },
  ],
};
const stalePlan = { ...currentPlan, weekStartDate: "2026-11-30" };

const clearDinner = `<meal_action>{"action":"clear_meal","date":"${TODAY}","mealType":"dinner"}</meal_action>`;

async function* streamOf(...chunks: string[]) {
  yield* chunks;
}

function postMessage(message: string) {
  return llmRoute.POST(jsonRequest("/api/llm", "POST", { message }));
}

/** The messages the route sent to the LLM; the first one is the system prompt. */
function sentMessages(): { role: string; content: string }[] {
  return llm.chatStream.mock.calls[0][0];
}

function systemPrompt(): string {
  return sentMessages()[0].content;
}

describe("llm: POST happy path", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    llm.chatStream.mockImplementation(() => streamOf("Here you go."));
    llm.getRecommendations.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads context for the signed-in user only", async () => {
    data.prefs.getPreferences.mockResolvedValueOnce(preferences as never);
    await postMessage("plan my week");
    expect(data.chat.getHistory).toHaveBeenCalledWith("user@example.com", 10);
    expect(data.prefs.getPreferences).toHaveBeenCalledWith("user@example.com");
    expect(data.meals.getUserMealPlans).toHaveBeenCalledWith("user@example.com");
    expect(llm.getRecommendations).toHaveBeenCalledWith("user@example.com", preferences);
    expect(data.activity.getRange).toHaveBeenCalledWith("user@example.com", "2026-12-14", TODAY);
  });

  it("puts the user's recent activity into the system prompt", async () => {
    data.activity.getRange.mockResolvedValueOnce([
      { userId: "user@example.com", date: TODAY, source: "apple_health", steps: 8412, activeCalories: 520, workouts: [], receivedAt: new Date(0) },
    ]);
    await postMessage("what should I eat tonight?");
    expect(systemPrompt()).toContain("- Wed: 8,412 steps, 520 active kcal");
  });

  it("skips ML recommendations and asks about restrictions when no preferences are saved", async () => {
    await postMessage("hi");
    expect(llm.getRecommendations).not.toHaveBeenCalled();
    expect(systemPrompt()).toContain("No preferences saved yet.");
    expect(systemPrompt()).toContain("No meal plans have been created yet.");
    expect(systemPrompt()).toContain("No personalized suggestions available for this session.");
  });

  it("puts dates, preferences and allergies into the system prompt", async () => {
    data.prefs.getPreferences.mockResolvedValueOnce(preferences as never);
    await postMessage("plan my week");
    const prompt = systemPrompt();
    expect(prompt).toContain("TODAY IS 2026-12-16. TOMORROW IS 2026-12-17.");
    expect(prompt).toContain("- NEVER include peanuts under any circumstances.");
    for (const line of [
      "- Dietary restrictions: vegetarian",
      "- Allergies (never suggest these): peanuts",
      "- Disliked ingredients (avoid): olives",
      "- Cuisine preferences: Italian",
      "- Daily caloric target: 2000 kcal",
      "- Weekly grocery budget: $80",
      "- Max cook time per meal: 30 minutes",
    ]) {
      expect(prompt).toContain(line);
    }
  });

  it("summarizes current plans from today onward and drops plans older than a week", async () => {
    data.meals.getUserMealPlans.mockResolvedValueOnce([stalePlan, currentPlan] as never);
    await postMessage("what's planned?");
    const prompt = systemPrompt();
    expect(prompt).toContain(
      [
        "Week of 2026-12-14:",
        "- Wednesday Dec 16: Breakfast: Oats (300 kcal) | Lunch: none | Dinner: none",
        "- Thursday Dec 17: no meals planned",
      ].join("\n"),
    );
    expect(prompt).not.toContain("Tuesday Dec 15");
    expect(prompt).not.toContain("Week of 2026-11-30");
  });

  it("lists at most 8 recommended foods", async () => {
    data.prefs.getPreferences.mockResolvedValueOnce(preferences as never);
    const foods = Array.from({ length: 10 }, (_, i) => ({ name: `Food ${i}`, calories: 100 + i }));
    llm.getRecommendations.mockResolvedValueOnce(foods);
    await postMessage("ideas?");
    expect(systemPrompt()).toContain("- Food 7 (107 kcal)");
    expect(systemPrompt()).not.toContain("Food 8");
  });

  it("sends no history separator when there is no history", async () => {
    await postMessage("hi");
    expect(sentMessages().map((m) => m.role)).toEqual(["user", "model", "user"]);
    expect(sentMessages().at(-1)).toEqual({ role: "user", content: "hi" });
  });

  it("dates history, drops long or meal-listing assistant replies, then adds a separator", async () => {
    const at = new Date("2026-12-10T09:00:00Z");
    data.chat.getHistory.mockResolvedValueOnce([
      { role: "user", content: "Dinner: anything with kcal?", timestamp: at },
      { role: "assistant", content: "Sure, happy to help.", timestamp: at },
      { role: "assistant", content: "Lunch: soup", timestamp: at },
      { role: "assistant", content: "x".repeat(501), timestamp: at },
    ] as never);
    await postMessage("new request");
    const [, , ...rest] = sentMessages();
    expect(rest.slice(0, 2)).toEqual([
      { role: "user", content: "[2026-12-10] Dinner: anything with kcal?" },
      { role: "model", content: "[2026-12-10] Sure, happy to help." },
    ]);
    expect(rest[2].content).toMatch(/^--- END OF CONVERSATION HISTORY ---/);
    expect(rest[3].role).toBe("model");
    expect(rest.at(-1)).toEqual({ role: "user", content: "new request" });
    expect(rest).toHaveLength(5);
  });

  it("saves the user message without the active-date prefix", async () => {
    await postMessage("  [Active date context: 2026-12-18] add lunch  ");
    expect(sentMessages().at(-1)?.content).toBe("[Active date context: 2026-12-18] add lunch");
    expect(data.chat.addMessage).toHaveBeenNthCalledWith(1, {
      userId: "user@example.com",
      role: "user",
      content: "add lunch",
    });
  });

  it("returns the full reply, counts valid actions and saves the reply without action blocks", async () => {
    llm.chatStream.mockImplementation(() =>
      streamOf("Cleared dinner. ", clearDinner, "<meal_action>{broken</meal_action>"),
    );
    const res = await postMessage("clear dinner");
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Meal-Actions-Count")).toBe("1");
    expect(await res.text()).toBe(`Cleared dinner. ${clearDinner}<meal_action>{broken</meal_action>`);
    expect(data.chat.addMessage).toHaveBeenLastCalledWith({
      userId: "user@example.com",
      role: "assistant",
      content: "Cleared dinner.",
    });
  });

  it("replies with an apology when the LLM stream fails", async () => {
    llm.chatStream.mockImplementation(async function* () {
      yield "partial";
      throw new Error("gemini down");
    });
    const res = await postMessage("hi");
    const apology = "Sorry, I couldn't generate a response. Please try again.";
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(apology);
    expect(data.chat.addMessage).toHaveBeenLastCalledWith(expect.objectContaining({ content: apology }));
  });

  it("replies with a timeout message when the LLM takes longer than 25 s", async () => {
    llm.chatStream.mockImplementation(async function* () {
      await new Promise(() => {});
    });
    const pending = postMessage("hi");
    await vi.waitFor(() => expect(llm.chatStream).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(LLM_TIMEOUT_MS);
    const res = await pending;
    expect(await res.text()).toBe("I'm taking too long to respond — please try again.");
    expect(res.headers.get("X-Meal-Actions-Count")).toBe("0");
  });

  it("returns 500 when loading context fails", async () => {
    data.meals.getUserMealPlans.mockRejectedValueOnce(new Error("db down"));
    const res = await postMessage("hi");
    expect(res.status).toBe(500);
    expect(llm.chatStream).not.toHaveBeenCalled();
  });
});
