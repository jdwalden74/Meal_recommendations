import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WrappedBanner, isWrappedSeason } from "@/components/wrapped/WrappedBanner";

describe("isWrappedSeason", () => {
  it.each([
    ["Dec 1", new Date(2026, 11, 1), true],
    ["Dec 31", new Date(2026, 11, 31, 23, 59), true],
    ["Nov 30", new Date(2026, 10, 30, 23, 59), false],
    ["Jan 1", new Date(2027, 0, 1), false],
  ])("%s → %s", (_label, today, expected) => {
    expect(isWrappedSeason(today)).toBe(expected);
  });
});

describe("WrappedBanner", () => {
  it("links to this year's Wrapped in December", () => {
    const html = renderToStaticMarkup(<WrappedBanner today={new Date(2026, 11, 5)} />);
    expect(html).toContain('href="/wrapped?preset=thisYear"');
    expect(html).toContain("Your 2026 Wrapped is ready");
  });

  it("shows nothing outside December", () => {
    expect(renderToStaticMarkup(<WrappedBanner today={new Date(2027, 0, 2)} />)).toBe("");
  });
});
