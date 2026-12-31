import { ActivityData, ChatHistoryData, MealPlanData, UserPreferencesData } from "@/lib/datalayer";
import { chatStream } from "@/lib/llm";
import type { LlmMessage } from "@/lib/llm";
import { parseAndValidateMealActions } from "@/lib/llmActions";
import { buildSystemPrompt, RECENT_ACTIVITY_DAYS } from "@/lib/llmPrompt";
import { getRecommendations } from "@/lib/ml";
import { getSessionUserId } from "@/lib/session";

export const dynamic = "force-dynamic";

// ─── Timeout error ────────────────────────────────────────────────────────────

class TimeoutError extends Error {}

// ─── POST /api/llm ─────────────────────────────────────────────────────────────
// Sends a user message to Gemini, saves both messages to history, streams reply.
// Body: { message: string }

export async function POST(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400 });
    }
    const { message } = (body as Record<string, unknown>) ?? {};

    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return Response.json(
        { error: "message must be a non-empty string." },
        { status: 400 }
      );
    }

    const trimmedMessage = message.trim();
    const today = new Date().toISOString().split("T")[0];
    const activityFrom = new Date();
    activityFrom.setDate(activityFrom.getDate() - (RECENT_ACTIVITY_DAYS - 1));

    // ── Load context (preferences + recent plans + history + activity) in parallel ─
    const chatData = new ChatHistoryData();
    const prefsData = new UserPreferencesData();
    const mealPlanData = new MealPlanData();

    const [history, preferences, allPlans, recentActivity] = await Promise.all([
      chatData.getHistory(userId, 10),
      prefsData.getPreferences(userId),
      mealPlanData.getUserMealPlans(userId),
      new ActivityData().getRange(userId, activityFrom.toISOString().split("T")[0], today),
    ]);

    const recommendations = preferences
      ? await getRecommendations(userId, preferences)
      : [];

    // Keep plans from the past 7 days onward (no stale history)
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - 7);
    const cutoffStr = cutoffDate.toISOString().split("T")[0];
    const recentPlans = allPlans.filter((p) => p.weekStartDate >= cutoffStr);

    // ── Build system prompt with context ──────────────────────────────────────
    const systemPrompt = buildSystemPrompt(preferences, recentPlans, today, recommendations, recentActivity);

    // ── Strip meal-plan confirmation messages from history ────────────────────
    // Assistant messages that are long or contain structured meal markers are
    // already reflected in the system-prompt meal plan JSON. Including them in
    // history double-counts old context and causes the model to reference stale
    // meals (e.g. "leftover Osso Buco"). User messages are always kept intact.
    const MEAL_CONTENT_RE = /Breakfast:|Lunch:|Dinner:|kcal|protein|carbs/i;
    const filteredHistory = history.filter(
      (m) => m.role !== "assistant" || (m.content.length <= 500 && !MEAL_CONTENT_RE.test(m.content))
    );

    // ── Build Gemini message list ─────────────────────────────────────────────
    const llmMessages: LlmMessage[] = [
      { role: "user", content: systemPrompt },
      { role: "model", content: "Understood! I'm ready to help with meal planning, taking your preferences and current meal plans into account." },
      ...filteredHistory.map((m) => ({
        role: (m.role === "assistant" ? "model" : "user") as "user" | "model",
        // Prefix each historical message with its date so the model can
        // distinguish old context from the current request and never reuses
        // dates from past plan confirmations in new <meal_action> blocks.
        content: `[${new Date(m.timestamp).toISOString().split("T")[0]}] ${m.content}`,
      })),
      // Clear separator so the LLM never treats the latest message as a
      // continuation of any pending question from history.
      ...(filteredHistory.length > 0
        ? [
            {
              role: "user" as const,
              content:
                "--- END OF CONVERSATION HISTORY ---\n" +
                "The messages above are READ-ONLY past context. Do NOT reference specific meals, " +
                "leftovers, or plans from that history unless the user explicitly asks you to. " +
                "The current meal plan state is shown in the system prompt above and is the " +
                "authoritative source. Respond ONLY to my next message as a completely fresh request.",
            },
            {
              role: "model" as const,
              content:
                "Understood. I will not reference past conversation meals or carry forward any " +
                "prior context. I will respond to your next message based solely on your current " +
                "meal plan and preferences as shown in the system prompt.",
            },
          ]
        : []),
      { role: "user", content: trimmedMessage },
    ];

    // ── Save user message ─────────────────────────────────────────────────────
    const cleanedMessage = trimmedMessage.replace(/^\[Active date context: \d{4}-\d{2}-\d{2}\]\s*/, "");
    await chatData.addMessage({ userId, role: "user", content: cleanedMessage });

    // ── Collect full reply ────────────────────────────────────────────────────
    // We buffer the entire LLM output before responding so that:
    //   (a) meal actions can be parsed and validated server-side, and
    //   (b) X-Meal-Actions-Count can be set as a true response header
    //       (HTTP headers must be sent before the body).
    let fullReply = "";
    try {
      await Promise.race([
        (async () => {
          for await (const chunk of chatStream(llmMessages)) {
            fullReply += chunk;
          }
        })(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new TimeoutError("LLM timeout")), 25000)
        ),
      ]);
    } catch (err) {
      if (err instanceof TimeoutError) {
        console.warn("[POST /api/llm] stream timed out after 25s");
        fullReply = "I'm taking too long to respond — please try again.";
      } else {
        console.error("[POST /api/llm] stream error", err);
        fullReply = "Sorry, I couldn't generate a response. Please try again.";
      }
    }

    // ── Parse & validate meal actions ─────────────────────────────────────────
    const mealActionsCount = parseAndValidateMealActions(fullReply);

    // ── Persist assistant reply (without action blocks) ───────────────────────
    const cleanReply = fullReply
      .replace(/<meal_action>[\s\S]*?<\/meal_action>/g, "")
      .trim();
    await chatData.addMessage({ userId, role: "assistant", content: cleanReply });

    // ── Return buffered reply as a streaming-compatible response ──────────────
    // The client reads via getReader() and handles both single-chunk and
    // multi-chunk bodies identically, so this is transparent to ChatBox.
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(fullReply));
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "X-Meal-Actions-Count": String(mealActionsCount),
      },
    });
  } catch (err) {
    console.error("[POST /api/llm]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}

// ─── GET /api/llm ──────────────────────────────────────────────────────────────
// Returns the user's chat history (convenience alias for /api/chat GET).

export async function GET(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const rawLimit = searchParams.get("limit");
    const limit = rawLimit ? parseInt(rawLimit, 10) : 50;

    const chatData = new ChatHistoryData();
    const history = await chatData.getHistory(userId, limit);
    return Response.json(history);
  } catch (err) {
    console.error("[GET /api/llm]", err);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  }
}
