import { createHash, randomBytes } from "crypto";

const TOKEN_BYTES = 32; // 256 random bits: not guessable, so a fast hash is enough to store it

/** A new random ingest token, URL-safe so it pastes cleanly into a Shortcut header. */
export function newIngestToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** The SHA-256 hex digest stored in place of the token. */
export function hashIngestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
