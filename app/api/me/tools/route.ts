import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";

export const dynamic = "force-dynamic";

// GET /api/me/tools — ids of the tools the signed-in user marked as used
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json([]);
  const rows = await db
    .select({ tool_id: schema.toolUsage.tool_id })
    .from(schema.toolUsage)
    .where(eq(schema.toolUsage.user_id, userId));
  return NextResponse.json(rows.map((r) => r.tool_id));
}
