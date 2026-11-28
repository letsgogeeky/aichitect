export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, lt, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";
import { catalogTool } from "@/lib/data/tools";
import type { FeedEvent, FeedResponse, ToolEventType, ToolEventMetadata } from "@/lib/types";

const LIMIT = 20;
const EMPTY: FeedResponse = { events: [], next_cursor: null };

// GET /api/feed — paginated tool activity feed
// Query params:
//   cursor      ISO timestamp — return events older than this
//   types       comma-separated ToolEventType values to filter
//   tools       comma-separated tool ids (takes precedence over saved_only)
//   saved_only  "true" — filter to tools in the signed-in user's saved stacks
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const cursor = searchParams.get("cursor");
  const typeFilter = searchParams.get("types")?.split(",").filter(Boolean) as
    | ToolEventType[]
    | undefined;
  const toolFilter = searchParams.get("tools")?.split(",").filter(Boolean);
  const savedOnly = searchParams.get("saved_only") === "true";

  const db = getDb();
  if (!db) return NextResponse.json(EMPTY);
  const { toolEvents: ev, savedStacks } = schema;

  // Resolve the saved-stack tool filter for signed-in users
  let savedToolIds: string[] | null = null;
  if (savedOnly && !toolFilter?.length) {
    const userId = await getSessionUserId();
    if (!userId) return NextResponse.json(EMPTY);
    const stacks = await db
      .select({ tool_ids: savedStacks.tool_ids })
      .from(savedStacks)
      .where(eq(savedStacks.user_id, userId));
    savedToolIds = [...new Set(stacks.flatMap((s) => s.tool_ids))];
    if (savedToolIds.length === 0) return NextResponse.json(EMPTY);
  }

  const filters: SQL[] = [];
  if (cursor) filters.push(lt(ev.detected_at, cursor));
  if (typeFilter?.length) filters.push(inArray(ev.type, typeFilter));
  if (toolFilter?.length) filters.push(inArray(ev.tool_id, toolFilter));
  else if (savedToolIds) filters.push(inArray(ev.tool_id, savedToolIds));

  const rows = await db
    .select()
    .from(ev)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(ev.detected_at))
    .limit(LIMIT + 1);

  const hasMore = rows.length > LIMIT;
  const page = hasMore ? rows.slice(0, LIMIT) : rows;

  // Events for tools no longer in the catalog are dropped, matching the old
  // inner join against the tools table.
  const events: FeedEvent[] = page.flatMap((row) => {
    const tool = catalogTool(row.tool_id);
    if (!tool) return [];
    return [
      {
        id: row.id,
        tool_id: row.tool_id,
        tool_name: tool.name,
        tool_category: tool.category,
        type: row.type as ToolEventType,
        metadata: row.metadata as ToolEventMetadata,
        detected_at: row.detected_at,
      },
    ];
  });

  const next_cursor = hasMore ? page[page.length - 1].detected_at : null;
  const headers = savedOnly
    ? undefined
    : { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" };
  return NextResponse.json({ events, next_cursor } satisfies FeedResponse, { headers });
}
