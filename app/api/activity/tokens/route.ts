import { hashIngestToken, newIngestToken } from "@/lib/activity/ingestToken";
import { IngestTokenData } from "@/lib/datalayer";
import { readJsonObject } from "@/lib/requestBody";
import { getSessionUserId } from "@/lib/session";
import { validateIngestTokenName } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

// GET /api/activity/tokens — the user's tokens, without hashes
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tokens = await new IngestTokenData().getTokens(userId);
  return NextResponse.json(tokens);
}

// POST /api/activity/tokens   Body: { name } — the token is in this response only; just its hash is stored
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const error = validateIngestTokenName(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const token = newIngestToken();
  const name = (body.name as string).trim();
  const result = await new IngestTokenData().createToken(userId, name, hashIngestToken(token));
  return NextResponse.json({ _id: result.insertedId, name, token }, { status: 201 });
}
