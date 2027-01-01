import { describe, expect, it } from "vitest";
import { hashSecretToken, newSecretToken } from "../secretToken";

describe("secret tokens", () => {
  it("are 256-bit URL-safe random strings, different every time", () => {
    const tokens = new Set(Array.from({ length: 20 }, newSecretToken));
    expect(tokens.size).toBe(20);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("hash to the SHA-256 hex digest", () => {
    expect(hashSecretToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
