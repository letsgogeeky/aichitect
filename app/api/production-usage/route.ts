import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { auth } from "@/auth";
import type { ProductionUsageSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

// "Used in production" reports, keyed either by a curated stack (stack_id) or
// by a tool set (tools). A tool-set report matches when it contains every
// requested tool. Volumes are tiny, so tool-set matching happens in JS.

interface Target {
  stackId: string | null;
  tools: string[];
}

function parseTarget(params: URLSearchParams): Target | null {
  const stackId = params.get("stack_id");
  const tools = params.get("tools")?.split(",").filter(Boolean) ?? [];
  if (!stackId && tools.length === 0) return null;
  return { stackId, tools };
}

async function summarize(target: Target, viewerId: string | null): Promise<ProductionUsageSummary> {
  const db = getDb();
  if (!db) return { count: 0, reported: false };
  const { productionUsage: pu } = schema;
  const rows = await db
    .select({ user_id: pu.user_id, tools: pu.tools })
    .from(pu)
    .where(target.stackId ? eq(pu.stack_id, target.stackId) : isNull(pu.stack_id));
  const matching = target.stackId
    ? rows
    : rows.filter((r) => target.tools.every((t) => r.tools.includes(t)));
  return {
    count: matching.length,
    reported: viewerId !== null && matching.some((r) => r.user_id === viewerId),
  };
}

// GET /api/production-usage?stack_id=… | ?tools=a,b
export async function GET(req: NextRequest) {
  const target = parseTarget(req.nextUrl.searchParams);
  if (!target) return NextResponse.json({ error: "stack_id or tools required" }, { status: 400 });
  const session = await auth();
  return NextResponse.json(await summarize(target, session?.user?.id ?? null));
}

// POST /api/production-usage?stack_id=… | ?tools=a,b — report as used in production
export async function POST(req: NextRequest) {
  const target = parseTarget(req.nextUrl.searchParams);
  if (!target) return NextResponse.json({ error: "stack_id or tools required" }, { status: 400 });
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  await db
    .insert(schema.productionUsage)
    .values({
      user_id: session.user.id,
      github_username: session.user.githubUsername,
      avatar_url: session.user.avatarUrl,
      stack_id: target.stackId,
      tools: target.tools,
    })
    .onConflictDoNothing();
  return NextResponse.json(await summarize(target, session.user.id));
}

// DELETE /api/production-usage?stack_id=… | ?tools=a,b — withdraw the report
export async function DELETE(req: NextRequest) {
  const target = parseTarget(req.nextUrl.searchParams);
  if (!target) return NextResponse.json({ error: "stack_id or tools required" }, { status: 400 });
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const { productionUsage: pu } = schema;
  await db
    .delete(pu)
    .where(
      and(
        eq(pu.user_id, session.user.id),
        target.stackId ? eq(pu.stack_id, target.stackId) : isNull(pu.stack_id)
      )
    );
  return NextResponse.json(await summarize(target, session.user.id));
}
