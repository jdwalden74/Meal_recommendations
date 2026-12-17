import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

/** The signed-in user's id (their email), or null when nobody is signed in. */
export async function getSessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return session?.user?.email || null;
}
