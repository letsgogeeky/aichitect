import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { auth } from "@/auth";
import { catalogTool } from "@/lib/data/tools";
import type { ToolUsageSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ toolId: string }> };
const EMPTY: ToolUsageSummary = { count: 0, avatars: [], used: false };

async function summarize(toolId: string, viewerId: string | null): Promise<ToolUsageSummary> {
  const db = getDb();
  if (!db) return EMPTY;
  const { toolUsage: u } = schema;
  const rows = await db
    .select({ user_id: u.user_id, github_username: u.github_username, avatar_url: u.avatar_url })
    .from(u)
    .where(eq(u.tool_id, toolId))
    .orderBy(desc(u.used_at));
  return {
    count: rows.length,
    avatars: rows
      .slice(0, 8)
      .map(({ github_username, avatar_url }) => ({ github_username, avatar_url })),
    used: viewerId !== null && rows.some((r) => r.user_id === viewerId),
  };
}

// GET /api/tools/[toolId]/usage — public usage count + avatars, plus the viewer's own flag
export async function GET(_req: Request, { params }: Params) {
  const { toolId } = await params;
  const session = await auth();
  return NextResponse.json(await summarize(toolId, session?.user?.id ?? null));
}

// POST /api/tools/[toolId]/usage — mark the tool as used by the signed-in user
export async function POST(_req: Request, { params }: Params) {
  const { toolId } = await params;
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!catalogTool(toolId)) return NextResponse.json({ error: "Unknown tool" }, { status: 404 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  await db
    .insert(schema.toolUsage)
    .values({
      user_id: session.user.id,
      github_username: session.user.githubUsername,
      avatar_url: session.user.avatarUrl,
      tool_id: toolId,
    })
    .onConflictDoNothing();
  return NextResponse.json(await summarize(toolId, session.user.id));
}

// DELETE /api/tools/[toolId]/usage — unmark
export async function DELETE(_req: Request, { params }: Params) {
  const { toolId } = await params;
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const { toolUsage: u } = schema;
  await db.delete(u).where(and(eq(u.user_id, session.user.id), eq(u.tool_id, toolId)));
  return NextResponse.json(await summarize(toolId, session.user.id));
}
