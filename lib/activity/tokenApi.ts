// Client calls for the profile page's ingest tokens (app/api/activity/tokens).

/** A token as listed: never the token itself or its hash. */
export interface IngestTokenSummary {
  _id: string;
  name: string;
  createdAt: string;
}

/** The user's tokens, newest first, or null when they couldn't be loaded. */
export async function listTokens(): Promise<IngestTokenSummary[] | null> {
  try {
    const res = await fetch("/api/activity/tokens");
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Creates a token and returns it (the only time it can be seen), or null when that failed. */
export async function createToken(name: string): Promise<string | null> {
  try {
    const res = await fetch("/api/activity/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    return res.status === 201 ? (await res.json()).token : null;
  } catch {
    return null;
  }
}

/** Revokes a token; true when the server did. */
export async function revokeToken(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/activity/tokens/${id}`, { method: "DELETE" });
    return res.ok;
  } catch {
    return false;
  }
}
