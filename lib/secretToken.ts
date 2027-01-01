import { createHash, randomBytes } from "crypto";

// Random secrets that stand in for a sign-in: activity ingest tokens and basket approval links.
// Only the hash is stored.

const TOKEN_BYTES = 32; // 256 random bits: not guessable, so a fast hash is enough to store it

/** A new random token, URL-safe so it pastes cleanly into a Shortcut header or a link. */
export function newSecretToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** The SHA-256 hex digest stored in place of the token. */
export function hashSecretToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
