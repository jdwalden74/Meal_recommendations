import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const publicPath = (src: string) => new URL(`../public${src}`, import.meta.url);
type ManifestIcon = { src: string; sizes: string; purpose: string };
const manifest: { icons: ManifestIcon[] } = JSON.parse(readFileSync(publicPath("/manifest.json"), "utf8"));

/** Width and height from a PNG's IHDR chunk, which always starts at byte 16. */
function pngSize(src: string): string {
  const png = readFileSync(publicPath(src));
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

describe("PWA icons", () => {
  it.each(manifest.icons.map((icon) => [icon.src, icon.sizes]))(
    "manifest icon %s exists in public/ at %s",
    (src, sizes) => {
      expect(existsSync(publicPath(src))).toBe(true);
      expect(pngSize(src)).toBe(sizes);
    }
  );

  it("has 192 and 512 icons plus a maskable 512", () => {
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
      ])
    );
  });

  // Read as text: importing app/layout.tsx would pull in next/font and global CSS.
  it("links an existing 180x180 apple-touch-icon from the layout metadata", () => {
    const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
    expect(layout).toContain('icons: { apple: "/apple-touch-icon.png" }');
    expect(pngSize("/apple-touch-icon.png")).toBe("180x180");
  });
});
