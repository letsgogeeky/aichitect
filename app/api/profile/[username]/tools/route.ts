import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export const dynamic = "force-dynamic";

// GET /api/profile/[username]/tools — public list of tools a GitHub user marked as used
export async function GET(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const db = getDb();
  if (!db) return NextResponse.json([]);
  const { toolUsage: u } = schema;
  const rows = await db
    .select({ tool_id: u.tool_id, avatar_url: u.avatar_url, used_at: u.used_at })
    .from(u)
    .where(eq(u.github_username, username))
    .orderBy(desc(u.used_at));
  return NextResponse.json(rows);
}
