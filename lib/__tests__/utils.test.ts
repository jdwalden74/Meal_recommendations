import { describe, expect, it } from "vitest";
// Imported through the "@/" alias on purpose: this also proves the alias
// from tsconfig.json resolves under Vitest.
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("joins class names", () => {
    expect(cn("px-2", "py-1")).toBe("px-2 py-1");
  });

  it("drops falsy values and handles conditional objects", () => {
    expect(cn("a", false, null, undefined, { b: true, c: false })).toBe("a b");
  });

  it("lets later Tailwind classes override conflicting earlier ones", () => {
    expect(cn("px-2 text-sm", "px-4")).toBe("text-sm px-4");
  });

  it("returns an empty string with no input", () => {
    expect(cn()).toBe("");
  });
});
