import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Called as a plain function: the effect runs straight away.
const mocks = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useEffect: (effect: () => void) => effect(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));

import { LocalDaySync } from "@/components/workouts/LocalDaySync";

const BROWSER_NOW = new Date(2027, 0, 3, 9); // Sun Jan 3 2027, the browser's local time

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(BROWSER_NOW);
});
afterEach(() => vi.useRealTimers());

describe("LocalDaySync", () => {
  it("reloads the page for the browser's day when it was rendered for another day", () => {
    LocalDaySync({ path: "/workouts/week", today: "2027-01-02" });
    expect(mocks.replace).toHaveBeenCalledWith("/workouts/week?today=2027-01-03");
  });

  it("leaves the page alone when it was rendered for the browser's day", () => {
    LocalDaySync({ path: "/workouts/week", today: "2027-01-03" });
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
