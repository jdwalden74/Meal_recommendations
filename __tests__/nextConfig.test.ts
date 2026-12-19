import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

const readRootFile = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

describe("next.config.ts", () => {
  it("no longer uses next-pwa", () => {
    expect(readRootFile("next.config.ts")).not.toContain("next-pwa");
    const { dependencies, devDependencies } = JSON.parse(readRootFile("package.json"));
    expect({ ...dependencies, ...devDependencies }).not.toHaveProperty("next-pwa");
  });

  it("is wrapped by Serwist, which keeps esbuild out of the server bundle", () => {
    expect(nextConfig.serverExternalPackages).toEqual(expect.arrayContaining(["esbuild", "esbuild-wasm"]));
  });

  it("keeps Turbopack, standalone output and the image hosts", () => {
    expect(nextConfig.turbopack).toEqual({});
    expect(nextConfig.output).toBe("standalone");
    expect(nextConfig.images?.remotePatterns?.map((pattern) => (pattern as { hostname: string }).hostname)).toEqual([
      "lh3.googleusercontent.com",
      "*.public.blob.vercel-storage.com",
    ]);
  });
});
