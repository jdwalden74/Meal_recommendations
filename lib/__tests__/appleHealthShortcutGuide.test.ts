import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validateActivityIngest } from "../validation";

const GUIDE = readFileSync(path.join(__dirname, "../../docs/setup/apple-health-shortcut.md"), "utf8");
const JSON_BLOCK = /```json\n([\s\S]*?)```/g;

describe("Apple Health Shortcut guide", () => {
  const blocks = [...GUIDE.matchAll(JSON_BLOCK)].map((match) => match[1]);

  it("has exactly one JSON sample, so this test can't silently check nothing", () => {
    expect(blocks).toHaveLength(1);
  });

  it("shows a sample payload the ingest API accepts", () => {
    expect(validateActivityIngest(JSON.parse(blocks[0]))).toBeNull();
  });
});
