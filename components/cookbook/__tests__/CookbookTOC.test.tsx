import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CookbookTOC } from "@/components/cookbook/CookbookTOC";

describe("CookbookTOC views", () => {
  it("offers All · Mine · Generated, starting on Mine", () => {
    const html = renderToStaticMarkup(<CookbookTOC initialRecipes={[]} />);

    expect(html).toMatch(/aria-pressed="false"[^>]*>All<[^]*aria-pressed="true"[^>]*>Mine<[^]*aria-pressed="false"[^>]*>Generated</);
  });
});
