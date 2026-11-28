import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import toolsJson from "@/data/tools.json";
import type { Tool, ToolEventType, ToolEventMetadata } from "@/lib/types";

export const dynamic = "force-dynamic";

export interface SnapshotPoint {
  recorded_at: string;
  stars: number | null;
  health_score: number | null;
  stars_delta: number | null;
}

export interface ToolEventSummary {
  type: ToolEventType;
  detected_at: string;
  metadata: ToolEventMetadata;
}

export interface SnapshotsResponse {
  tool_id: string;
  snapshots: SnapshotPoint[];
  latest_event: ToolEventSummary | null;
}

const tools = toolsJson as Tool[];
const toolSet = new Set(tools.map((t) => t.id));

export async function GET(req: NextRequest, { params }: { params: Promise<{ toolId: string }> }) {
  const { toolId } = await params;

  if (!toolSet.has(toolId)) {
    return NextResponse.json({ error: "Tool not found" }, { status: 404 });
  }

  const daysParam = req.nextUrl.searchParams.get("days");
  const days = Math.min(365, Math.max(7, parseInt(daysParam ?? "90", 10) || 90));

  const db = getDb();
  if (!db) {
    return NextResponse.json({
      tool_id: toolId,
      snapshots: [],
      latest_event: null,
    } satisfies SnapshotsResponse);
  }

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { toolSnapshots: snap, toolEvents: ev } = schema;
  const [snapshots, events] = await Promise.all([
    db
      .select({
        recorded_at: snap.recorded_at,
        stars: snap.stars,
        health_score: snap.health_score,
        stars_delta: snap.stars_delta,
      })
      .from(snap)
      .where(and(eq(snap.tool_id, toolId), gte(snap.recorded_at, since)))
      .orderBy(asc(snap.recorded_at)),
    db
      .select({ type: ev.type, detected_at: ev.detected_at, metadata: ev.metadata })
      .from(ev)
      .where(and(eq(ev.tool_id, toolId), gte(ev.detected_at, thirtyDaysAgo)))
      .orderBy(desc(ev.detected_at))
      .limit(1),
  ]);

  const latest_event: ToolEventSummary | null = events[0]
    ? {
        type: events[0].type as ToolEventType,
        detected_at: events[0].detected_at,
        metadata: events[0].metadata as ToolEventMetadata,
      }
    : null;

  return NextResponse.json({
    tool_id: toolId,
    snapshots,
    latest_event,
  } satisfies SnapshotsResponse);
}
