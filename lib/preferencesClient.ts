import { LlmPreferenceAction } from "@/lib/interfaces";

// Browser-side preference changes made through the meal chat.

/**
 * Saves the last set_preference action's defaultServings (a later "from now on" replaces an
 * earlier one) and returns a line for the chat reply, or "" when there is no such action.
 */
export async function applyPreferenceActions(actions: LlmPreferenceAction[]): Promise<string> {
  const last = actions.at(-1);
  if (!last) return "";

  const { defaultServings } = last;
  try {
    const res = await fetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defaultServings }),
    });
    if (res.ok) return `\u2713 Recipes now default to ${defaultServings} serving${defaultServings !== 1 ? "s" : ""}`;
  } catch {
    // Reported below like a failed save.
  }
  return "\u26a0\ufe0f Couldn't save your default servings. You can set them on your profile.";
}
