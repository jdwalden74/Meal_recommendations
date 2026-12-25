import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyPreferenceActions } from "@/lib/preferencesClient";

const fetchMock = vi.fn();
const setServings = (defaultServings: number) => ({ action: "set_preference" as const, defaultServings });
const FAILED = "\u26a0\ufe0f Couldn't save your default servings. You can set them on your profile.";

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("applyPreferenceActions", () => {
  it("does nothing without a set_preference action", async () => {
    await expect(applyPreferenceActions([])).resolves.toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves the last action's defaultServings once and confirms it", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));

    await expect(applyPreferenceActions([setServings(4), setServings(2)])).resolves.toBe(
      "\u2713 Recipes now default to 2 servings"
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defaultServings: 2 }),
    });
  });

  it("says serving, not servings, for 1", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    await expect(applyPreferenceActions([setServings(1)])).resolves.toBe("\u2713 Recipes now default to 1 serving");
  });

  it.each([
    ["a 404 (no preferences yet)", () => fetchMock.mockResolvedValueOnce(new Response("{}", { status: 404 }))],
    ["a network failure", () => fetchMock.mockRejectedValueOnce(new TypeError("offline"))],
  ])("reports %s", async (_label, fail) => {
    fail();
    await expect(applyPreferenceActions([setServings(2)])).resolves.toBe(FAILED);
  });
});
