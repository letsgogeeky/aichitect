export const dynamic = "force-dynamic";

import { unstable_cache } from "next/cache";
import { and, desc, gte, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import type { ToolEventType, ToolEventMetadata } from "@/lib/types";

export type RiskSignal = "at_risk" | "pricing_changed" | "gaining_traction";

export interface ToolRiskSignal {
  tool_id: string;
  signal: RiskSignal | null;
  event_type: ToolEventType | null;
  detected_at: string | null;
  metadata: ToolEventMetadata | null;
}

interface EventsResponse {
  signals: ToolRiskSignal[];
}

// Signal priority: higher index = lower priority (at_risk wins)
const SIGNAL_PRIORITY: RiskSignal[] = ["at_risk", "pricing_changed", "gaining_traction"];

function classifyEvent(type: ToolEventType, metadata: ToolEventMetadata): RiskSignal | null {
  switch (type) {
    case "stale_transition":
    case "archived_detected":
      return "at_risk";
    case "health_score_change": {
      const delta = (metadata as { delta?: number }).delta ?? 0;
      if (delta < -10) return "at_risk";
      if (delta > 10) return "gaining_traction";
      return null;
    }
    case "pricing_change":
      return "pricing_changed";
    case "star_milestone":
      return "gaining_traction";
    default:
      return null;
  }
}

const fetchSignals = unstable_cache(
  async (sortedIds: string[]): Promise<ToolRiskSignal[]> => {
    const db = getDb();
    if (!db)
      return sortedIds.map((id) => ({
        tool_id: id,
        signal: null,
        event_type: null,
        detected_at: null,
        metadata: null,
      }));

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const { toolEvents: ev } = schema;
    let events: {
      tool_id: string;
      type: string;
      detected_at: string;
      metadata: Record<string, unknown>;
    }[];
    try {
      events = await db
        .select({
          tool_id: ev.tool_id,
          type: ev.type,
          detected_at: ev.detected_at,
          metadata: ev.metadata,
        })
        .from(ev)
        .where(and(inArray(ev.tool_id, sortedIds), gte(ev.detected_at, thirtyDaysAgo)))
        .orderBy(desc(ev.detected_at));
    } catch {
      return sortedIds.map((id) => ({
        tool_id: id,
        signal: null,
        event_type: null,
        detected_at: null,
        metadata: null,
      }));
    }

    const signalMap = new Map<string, ToolRiskSignal>();

    for (const e of events) {
      const signal = classifyEvent(
        e.type as ToolEventType,
        (e.metadata ?? {}) as ToolEventMetadata
      );
      if (!signal) continue;

      const existing = signalMap.get(e.tool_id);
      if (!existing) {
        signalMap.set(e.tool_id, {
          tool_id: e.tool_id as string,
          signal,
          event_type: e.type as ToolEventType,
          detected_at: e.detected_at as string,
          metadata: (e.metadata ?? {}) as ToolEventMetadata,
        });
      } else {
        const existingPriority = SIGNAL_PRIORITY.indexOf(existing.signal!);
        const newPriority = SIGNAL_PRIORITY.indexOf(signal);
        if (newPriority < existingPriority) {
          signalMap.set(e.tool_id, {
            tool_id: e.tool_id as string,
            signal,
            event_type: e.type as ToolEventType,
            detected_at: e.detected_at as string,
            metadata: (e.metadata ?? {}) as ToolEventMetadata,
          });
        }
      }
    }

    return sortedIds.map(
      (id) =>
        signalMap.get(id) ?? {
          tool_id: id,
          signal: null,
          event_type: null,
          detected_at: null,
          metadata: null,
        }
    );
  },
  ["pulse-signals"],
  { revalidate: 300 }
);

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const tool_ids = (body as { tool_ids?: unknown }).tool_ids;
  if (!Array.isArray(tool_ids) || tool_ids.length === 0 || tool_ids.length > 30) {
    return NextResponse.json(
      { error: "tool_ids must be a non-empty array of at most 30 items" },
      { status: 400 }
    );
  }

  const sortedIds = [...tool_ids].sort() as string[];
  const signals = await fetchSignals(sortedIds);

  // Re-order signals to match the original request order
  const signalMap = new Map(signals.map((s) => [s.tool_id, s]));
  const ordered: ToolRiskSignal[] = tool_ids.map(
    (id) =>
      signalMap.get(id as string) ?? {
        tool_id: id as string,
        signal: null,
        event_type: null,
        detected_at: null,
        metadata: null,
      }
  );

  return NextResponse.json({ signals: ordered } satisfies EventsResponse);
}
