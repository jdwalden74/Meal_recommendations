import { NextResponse } from "next/server";

/** Reads a request's JSON object body, or returns the 400 response to send back instead. */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Body must be a JSON object." }, { status: 400 });
  }
  return body as Record<string, unknown>;
}
