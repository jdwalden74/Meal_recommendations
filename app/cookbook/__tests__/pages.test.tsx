import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRecipes: vi.fn(),
  RecipeBook: () => null,
}));

vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { email: "user@example.com" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/datalayer", () => ({
  RecipeData: function RecipeData() {
    return { getRecipes: mocks.getRecipes };
  },
}));
vi.mock("@/components/cookbook/RecipeBook", () => ({ RecipeBook: mocks.RecipeBook }));

import CookbookPage from "@/app/cookbook/page";
import RecipePage from "@/app/cookbook/[id]/page";

/** The first element of this component type in a rendered server-component tree. */
function findElement(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) return node.map((child) => findElement(child, type)).find(Boolean);
  if (!node || typeof node !== "object" || !("props" in node)) return undefined;
  const element = node as ReactElement<{ children?: ReactNode }>;
  if (element.type === type) return element as ReactElement<Record<string, unknown>>;
  return findElement(element.props.children, type);
}

beforeEach(() => {
  mocks.getRecipes.mockReset();
});

describe("cookbook page", () => {
  it("lists the signed-in user's Mine view, hiding unsaved generated recipes", async () => {
    mocks.getRecipes.mockResolvedValueOnce([]);
    await CookbookPage();

    expect(mocks.getRecipes).toHaveBeenCalledWith("user@example.com", { view: "mine" });
  });
});

describe("recipe page", () => {
  const manual = { _id: "a1", title: "Chili" };
  const saved = { _id: "a2", title: "Curry", source: "generated", savedToCookbook: true };
  const unsaved = { _id: "a3", title: "Tacos", source: "generated" };
  const opened = { _id: "a4", title: "Soup", source: "generated" };

  it("swipes through the Mine view plus the opened recipe, skipping other unsaved generated ones", async () => {
    mocks.getRecipes.mockResolvedValueOnce([manual, saved, unsaved, opened]);
    const page = await RecipePage({ params: Promise.resolve({ id: "a4" }) });

    const book = findElement(page, mocks.RecipeBook);
    expect(book?.props.recipes).toEqual([manual, saved, opened]);
    expect(book?.props.initialIndex).toBe(2);
  });
});
