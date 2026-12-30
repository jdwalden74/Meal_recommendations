import type { FormEvent, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findElements } from "@/components/workouts/__tests__/elementTree";

// Called as a plain function: the component's useState calls, in order (tokens, name, newToken,
// creating, failed), hand back `state[i]` and the setter `setters[i]`; effects are collected, not run.
const STATE_COUNT = 5;
const mocks = vi.hoisted(() => ({
  state: [] as unknown[],
  setters: [] as ReturnType<typeof vi.fn>[],
  effects: [] as (() => void)[],
  listTokens: vi.fn(),
  createToken: vi.fn(),
  revokeToken: vi.fn(),
}));
vi.mock("react", async (importOriginal) => {
  let call = 0;
  return {
    ...(await importOriginal<typeof import("react")>()),
    useState: () => {
      const index = call++ % 5; // STATE_COUNT (vi.mock is hoisted above the constant)
      return [mocks.state[index], mocks.setters[index]];
    },
    useEffect: (effect: () => void) => mocks.effects.push(effect),
  };
});
vi.mock("@/lib/activity/tokenApi", () => ({
  listTokens: mocks.listTokens,
  createToken: mocks.createToken,
  revokeToken: mocks.revokeToken,
}));

import { IngestTokens } from "@/components/profile/IngestTokens";

const IPHONE = { _id: "t1", name: "iPhone", createdAt: "2026-12-30T06:00:00.000Z" };
const [setTokens, setName, setNewToken, setCreating, setFailed] = Array.from({ length: STATE_COUNT }, () => vi.fn());

function render({ tokens = [IPHONE], name = "", newToken = null as string | null, creating = false, failed = false } = {}) {
  mocks.state = [tokens, name, newToken, creating, failed];
  return IngestTokens();
}
const byText = (tree: ReactElement, text: string) => findElements(tree, (element) => element.props.children === text)[0];
const click = (tree: ReactElement, text: string) => (byText(tree, text).props.onClick as () => Promise<void>)();
const flush = () => new Promise((resolve) => setTimeout(resolve));

async function submit(tree: ReactElement) {
  const preventDefault = vi.fn();
  const form = findElements(tree, (element) => element.type === "form")[0];
  await (form.props.onSubmit as (e: Partial<FormEvent>) => Promise<void>)({ preventDefault });
  return preventDefault;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setters = [setTokens, setName, setNewToken, setCreating, setFailed];
  mocks.effects = [];
  mocks.listTokens.mockResolvedValue([IPHONE]);
});

afterEach(() => vi.unstubAllGlobals());

describe("IngestTokens", () => {
  it.each([
    ["shows the list", [IPHONE], false],
    ["shows the error when they can't be loaded", null, true],
  ])("on open, loads the tokens and %s", async (_label, listed, failed) => {
    mocks.listTokens.mockResolvedValueOnce(listed);
    render();
    mocks.effects.forEach((effect) => effect());
    await flush();
    expect(setFailed).toHaveBeenCalledWith(failed);
    if (listed) expect(setTokens).toHaveBeenCalledWith(listed);
    else expect(setTokens).not.toHaveBeenCalled();
  });

  it("creating a token stays on the page, shows the token once, clears the name and reloads the list", async () => {
    mocks.createToken.mockResolvedValueOnce("secret-token");
    const preventDefault = await submit(render({ name: "  iPhone Shortcut " }));
    expect(preventDefault).toHaveBeenCalled();
    expect(mocks.createToken).toHaveBeenCalledWith("iPhone Shortcut");
    expect(setCreating.mock.calls).toEqual([[true], [false]]);
    expect(setNewToken).toHaveBeenCalledWith("secret-token");
    expect(setName).toHaveBeenCalledWith("");
    expect(setTokens).toHaveBeenCalledWith([IPHONE]);
  });

  it("when creating fails, says so and shows no token", async () => {
    mocks.createToken.mockResolvedValueOnce(null);
    await submit(render({ name: "iPhone" }));
    expect(setFailed).toHaveBeenCalledWith(true);
    expect(setNewToken).not.toHaveBeenCalled();
  });

  it.each([
    ["disabled while creating", "iPhone", true, true],
    ["disabled with a blank name", "  ", false, true],
    ["enabled with a name", "iPhone", false, false],
  ])("the Create button is %s", (_label, name, creating, disabled) => {
    expect(byText(render({ name, creating }), "Create token").props.disabled).toBe(disabled);
  });

  it("a confirmed revoke revokes that token, hides the just-created token and reloads the list", async () => {
    vi.stubGlobal("window", { confirm: () => true });
    mocks.revokeToken.mockResolvedValueOnce(true);
    await click(render(), "Revoke");
    expect(mocks.revokeToken).toHaveBeenCalledWith("t1");
    expect(setNewToken).toHaveBeenCalledWith(null);
    expect(setTokens).toHaveBeenCalledWith([IPHONE]);
  });

  it("a cancelled revoke does nothing", async () => {
    vi.stubGlobal("window", { confirm: () => false });
    await click(render(), "Revoke");
    expect(mocks.revokeToken).not.toHaveBeenCalled();
  });

  it("a failed revoke says so and keeps the list", async () => {
    vi.stubGlobal("window", { confirm: () => true });
    mocks.revokeToken.mockResolvedValueOnce(false);
    await click(render(), "Revoke");
    expect(setFailed).toHaveBeenCalledWith(true);
    expect(setTokens).not.toHaveBeenCalled();
  });

  it.each([
    ["copies it", vi.fn().mockResolvedValue(undefined), false],
    ["says so when copying fails", vi.fn().mockRejectedValue(new Error("denied")), true],
  ])("Copy %s", async (_label, writeText, failed) => {
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await click(render({ newToken: "secret-token" }), "Copy");
    await flush();
    expect(writeText).toHaveBeenCalledWith("secret-token");
    expect(setFailed.mock.calls).toEqual(failed ? [[true]] : []);
  });

  it.each([
    ["shows the copy-it-now token box right after creating", "secret-token", true],
    ["shows no token otherwise", null, false],
  ])("%s", (_label, newToken, shown) => {
    const markup = renderToStaticMarkup(render({ newToken }));
    expect(markup.includes("won&#x27;t be shown again")).toBe(shown);
    expect(markup.includes("secret-token")).toBe(shown);
  });

  it("lists each token by name with a Revoke button, and the error when something failed", () => {
    const markup = renderToStaticMarkup(render({ failed: true }));
    expect(markup).toContain("iPhone");
    expect(markup).toContain("Revoke");
    expect(markup).toContain("Something went wrong");
  });
});
