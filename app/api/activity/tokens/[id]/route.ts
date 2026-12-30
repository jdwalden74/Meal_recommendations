import { IngestTokenData } from "@/lib/datalayer";
import { getSessionUserId } from "@/lib/session";
import { isObjectId } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

// DELETE /api/activity/tokens/[id] — revokes the token; 404 when it isn't the user's
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const result = isObjectId(id) ? await new IngestTokenData().revokeToken(userId, id) : null;
  if (!result?.deletedCount) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
