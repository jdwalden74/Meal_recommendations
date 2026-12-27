import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findElements } from "./elementTree";

// Called as a plain function: useState hands back `status` and records its setter.
const mocks = vi.hoisted(() => ({ status: "idle", setStatus: vi.fn(), push: vi.fn(), startSession: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: () => [mocks.status, mocks.setStatus],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/workouts/sessionApi", () => ({ startSession: mocks.startSession }));

import { StartWorkoutButton } from "@/components/workouts/StartWorkoutButton";

const button = (templateId?: string) => StartWorkoutButton({ templateId, label: "Start", className: "" });
const buttonElement = (templateId?: string) => findElements(button(templateId), (element) => element.type === "button")[0];
const click = (templateId?: string) => (buttonElement(templateId).props.onClick as () => Promise<void>)();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.status = "idle";
});

describe("StartWorkoutButton", () => {
  it.each([["t1"], [undefined]])("starts the workout for template %s and opens it", async (templateId) => {
    mocks.startSession.mockResolvedValueOnce("s1");

    await click(templateId);

    expect(mocks.startSession).toHaveBeenCalledWith(templateId);
    expect(mocks.setStatus.mock.calls).toEqual([["starting"]]);
    expect(mocks.push).toHaveBeenCalledWith("/workouts/session/s1");
  });

  it("when it can't start, stays put and says so", async () => {
    mocks.startSession.mockResolvedValueOnce(null);

    await click("t1");

    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.setStatus.mock.calls).toEqual([["starting"], ["failed"]]);
  });

  it.each([
    ["idle", false, false],
    ["starting", true, false],
    ["failed", false, true],
  ])("while %s: disabled %s, 'Couldn't start' shown %s", (status, disabled, shown) => {
    mocks.status = status;

    expect(buttonElement().props.disabled).toBe(disabled);
    expect(renderToStaticMarkup(button()).includes("start. Try again")).toBe(shown);
  });
});
