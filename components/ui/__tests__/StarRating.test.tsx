import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findElements } from "@/components/workouts/__tests__/elementTree";

// Called as a plain function: state setters are spies and callbacks are used as written.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useCallback: (callback: unknown) => callback,
}));

import { StarRating } from "@/components/ui/StarRating";

const nutrition = { calories: 500, protein: 30, carbs: 40, fat: 20 };
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function rateFourStars(mealType?: "dinner") {
  const stars = StarRating({ value: null, onChange: vi.fn(), mealId: "m1", mealName: "Chili", nutrition, mealType });
  const [fourth] = findElements(stars, (element) => element.props["aria-label"] === "Rate 4 out of 5");
  await (fourth.props.onClick as () => Promise<void>)();
  return JSON.parse(fetchMock.mock.calls[0][1].body);
}

describe("StarRating", () => {
  it("saves the rating with the meal's type", async () => {
    expect(await rateFourStars("dinner")).toEqual({ mealId: "m1", mealName: "Chili", rating: 4, nutrition, mealType: "dinner" });
  });

  it("saves without a type when the meal has none", async () => {
    expect(await rateFourStars()).not.toHaveProperty("mealType");
  });
});
