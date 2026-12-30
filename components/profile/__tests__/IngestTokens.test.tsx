import type { FormEvent, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findElements } from "@/components/workouts/__tests__/elementTree";

// Called as a plain function: each useState call, in order, hands back the next value in `state`
// (tokens, name, newToken, failed) and records its setter; effects don't run.
const mocks = vi.hoisted(() => ({
  state: [] as unknown[],
  setters: [] as ReturnType<typeof vi.fn>[],
  listTokens: vi.fn(),
  createToken: vi.fn(),
  revokeToken: vi.fn(),
}));
vi.mock("react", async (importOriginal) => {
  let call = 0;
  return {
    ...(await importOriginal<typeof import("react")>()),
    useState: () => {
      const index = call++ % 4;
      return [mocks.state[index], mocks.setters[index]];
    },
    useEffect: () => {},
  };
});
vi.mock("@/lib/activity/tokenApi", () => ({
  listTokens: mocks.listTokens,
  createToken: mocks.createToken,
  revokeToken: mocks.revokeToken,
}));

import { IngestTokens } from "@/components/profile/IngestTokens";

const IPHONE = { _id: "t1", name: "iPhone", createdAt: "2026-12-30T06:00:00.000Z" };
const [setTokens, setName, setNewToken, setFailed] = Array.from({ length: 4 }, () => vi.fn());

function render({ tokens = [IPHONE], name = "", newToken = null as string | null, failed = false } = {}) {
  mocks.state = [tokens, name, newToken, failed];
  return IngestTokens();
}
const byText = (tree: ReactElement, text: string) =>
  findElements(tree, (element) => element.props.children === text)[0];
const submit = (tree: ReactElement) =>
  (findElements(tree, (element) => element.type === "form")[0].props.onSubmit as (e: Partial<FormEvent>) => Promise<void>)({
    preventDefault: () => {},
  });
const clickRevoke = (tree: ReactElement) => (byText(tree, "Revoke").props.onClick as () => Promise<void>)();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setters = [setTokens, setName, setNewToken, setFailed];
  mocks.listTokens.mockResolvedValue([IPHONE]);
});

describe("IngestTokens", () => {
  it("creating a token shows it once, clears the name and reloads the list", async () => {
    mocks.createToken.mockResolvedValueOnce("secret-token");
    await submit(render({ name: "  iPhone Shortcut " }));
    expect(mocks.createToken).toHaveBeenCalledWith("iPhone Shortcut");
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
    ["confirmed", true, 1],
    ["cancelled", false, 0],
  ])("revoking, %s, calls the server %i times", async (_label, confirmed, calls) => {
    vi.stubGlobal("window", { confirm: () => confirmed });
    mocks.revokeToken.mockResolvedValueOnce(true);
    await clickRevoke(render());
    expect(mocks.revokeToken).toHaveBeenCalledTimes(calls);
    if (calls) expect(mocks.revokeToken).toHaveBeenCalledWith("t1");
    vi.unstubAllGlobals();
  });

  it.each([
    ["just created", "secret-token", true],
    ["otherwise", null, false],
  ])("shows the copy-it-now token box %s: %s", (_label, newToken, shown) => {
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
