import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

// Build Vite aliases from tsconfig.json "paths" so tests resolve imports
// (e.g. "@/lib/utils") exactly like the app does. Only "prefix/*" patterns
// are supported, which is all this project uses.
function aliasesFromTsconfig() {
  const tsconfig = JSON.parse(readFileSync(path.join(root, "tsconfig.json"), "utf8"));
  const paths: Record<string, string[]> = tsconfig.compilerOptions?.paths ?? {};
  return Object.entries(paths).map(([key, [target]]) => ({
    find: new RegExp(`^${key.replace(/\*$/, "").replace(/[.+?^${}()|[\]\\]/g, "\\$&")}`),
    replacement: path.join(root, target.replace(/\*$/, "")) + "/",
  }));
}

export default defineConfig({
  resolve: { alias: aliasesFromTsconfig() },
  test: {
    environment: "node",
    include: ["**/*.test.ts", "**/*.test.tsx"],
    exclude: ["node_modules/**", ".next/**", "ml/**"],
    coverage: {
      provider: "v8",
      include: ["lib/**", "app/api/**"],
      exclude: ["**/__tests__/**"],
      reporter: ["text"],
      // Ratchet: the current coverage, rounded down. Raise these as tests are added; never lower them.
      thresholds: { lines: 86, statements: 86, branches: 92, functions: 80 },
    },
  },
});
