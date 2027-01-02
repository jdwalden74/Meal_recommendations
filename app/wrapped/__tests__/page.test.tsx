import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: { current: { user: { email: "user@example.com" } } as unknown },
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
  userStats: vi.fn(),
  WrappedStory: vi.fn<(props: { cards: unknown[] }) => null>(() => null),
}));
vi.mock("next-auth", () => ({ getServerSession: async () => mocks.session.current }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/stats/userStats", () => ({ userStats: mocks.userStats }));
vi.mock("@/components/wrapped/WrappedStory", () => ({ WrappedStory: mocks.WrappedStory }));

import WrappedPage from "@/app/wrapped/page";

const USER = "user@example.com";
const meals = (value: number) => ({ id: "meals.daysEaten", sourceId: "meals", title: "Days with meals", value: { kind: "number", value }, sampleSize: value });
/** The key of the first element of `type` in the tree the page returned (before rendering). */
const keyOf = (node: ReactNode, type: unknown): string | null | undefined => {
  if (Array.isArray(node)) return node.map((child) => keyOf(child, type)).find((key) => key !== undefined);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return node.type === type ? node.key : keyOf(node.props.children, type);
};
const render = async (search: Record<string, string>) => renderToStaticMarkup(await WrappedPage({ searchParams: Promise.resolve(search) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.current = { user: { email: USER } };
  mocks.userStats.mockImplementation(async (_user, ranges) => ranges.map((range: unknown, i: number) => ({ range, stats: [meals(i === 0 ? 30 : 20)] })));
});

describe("Wrapped page", () => {
  it("sends a signed-out visitor to log in", async () => {
    mocks.session.current = null;
    await expect(render({})).rejects.toThrow("NEXT_REDIRECT /login");
    expect(mocks.userStats).not.toHaveBeenCalled();
  });

  it("tells the story of the chosen range compared with the period of the same length before it", async () => {
    const html = await render({ from: "2026-12-01", to: "2026-12-31" });

    expect(mocks.userStats).toHaveBeenCalledWith(USER, [
      { from: "2026-12-01", to: "2026-12-31" },
      { from: "2026-10-31", to: "2026-11-30" },
    ]);
    const [{ cards }] = mocks.WrappedStory.mock.calls[0];
    expect(cards).toEqual([{ id: "intro", title: "Your meals", section: "fun", stats: [{ stat: meals(30), change: 10 }] }]);
    expect(html).not.toContain('aria-current="page"'); // a custom range is no preset
  });

  it("starts a new story at its first card when the range changes, by keying it by range", async () => {
    const storyKey = async (search: Record<string, string>) => keyOf(await WrappedPage({ searchParams: Promise.resolve(search) }), mocks.WrappedStory);

    expect(await storyKey({ from: "2026-01-01", to: "2026-12-31" })).toBe("2026-01-01:2026-12-31");
    expect(await storyKey({ from: "2026-12-01", to: "2026-12-31" })).toBe("2026-12-01:2026-12-31");
  });

  it("marks the chosen preset", async () => {
    const html = await render({ preset: "lastYear" });
    expect(html.match(/<a[^>]*aria-current="page"[^>]*>([^<]*)</)?.[1]).toBe("Last year");
  });

  it("shows why a custom range can't be used, without loading any stats", async () => {
    const html = await render({ from: "2026-12-02", to: "2026-12-01" });

    expect(html).toContain("from must not be after to");
    expect(mocks.userStats).not.toHaveBeenCalled();
    expect(mocks.WrappedStory).not.toHaveBeenCalled();
  });
});
