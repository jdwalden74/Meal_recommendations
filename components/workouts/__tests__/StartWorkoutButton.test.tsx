import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findElements } from "./elementTree";

// Called as a plain function: useState hands back `failed` (default false) and records its setter.
const mocks = vi.hoisted(() => ({ failed: false, setFailed: vi.fn(), push: vi.fn(), startSession: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: () => [mocks.failed, mocks.setFailed],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/workouts/sessionApi", () => ({ startSession: mocks.startSession }));

import { StartWorkoutButton } from "@/components/workouts/StartWorkoutButton";

const button = (templateId?: string) => StartWorkoutButton({ templateId, label: "Start", className: "" });
const click = (templateId?: string) => {
  const [start] = findElements(button(templateId), (element) => element.type === "button");
  return (start.props.onClick as () => Promise<void>)();
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.failed = false;
});

describe("StartWorkoutButton", () => {
  it.each([["t1"], [undefined]])("starts the workout for template %s and opens it", async (templateId) => {
    mocks.startSession.mockResolvedValueOnce("s1");

    await click(templateId);

    expect(mocks.startSession).toHaveBeenCalledWith(templateId);
    expect(mocks.push).toHaveBeenCalledWith("/workouts/session/s1");
    expect(mocks.setFailed).toHaveBeenCalledWith(false);
  });

  it("when it can't start, stays put and says so", async () => {
    mocks.startSession.mockResolvedValueOnce(null);

    await click("t1");

    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.setFailed).toHaveBeenCalledWith(true);
  });

  it.each([
    [false, false],
    [true, true],
  ])("failed %s → 'Couldn't start' shown: %s", (failed, shown) => {
    mocks.failed = failed;

    expect(renderToStaticMarkup(button()).includes("start. Try again")).toBe(shown);
  });
});
