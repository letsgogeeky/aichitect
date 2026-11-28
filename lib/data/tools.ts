import { and, desc, eq, isNotNull, lte } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { Tool } from "@/lib/types";
import toolsJson from "@/data/tools.json";
import { applySignals } from "./signals";

const catalog = toolsJson as Tool[];

/** Catalog tools with live signals (stars, health, benchmarks) overlaid. */
export async function getTools(): Promise<Tool[]> {
  const db = getDb();
  if (!db) return catalog;
  try {
    return applySignals(catalog, await db.select().from(schema.toolSignals));
  } catch (err) {
    console.error("[getTools] signals read failed, serving catalog only:", err);
    return catalog;
  }
}

export async function getToolById(id: string): Promise<Tool | null> {
  const tool = catalog.find((t) => t.id === id);
  if (!tool) return null;
  const db = getDb();
  if (!db) return tool;
  try {
    const rows = await db
      .select()
      .from(schema.toolSignals)
      .where(eq(schema.toolSignals.tool_id, id));
    return applySignals([tool], rows)[0];
  } catch {
    return tool;
  }
}

export type ToolEvent = typeof schema.toolEvents.$inferSelect;

export async function getToolEvents(toolId: string, type?: string): Promise<ToolEvent[]> {
  const db = getDb();
  if (!db) return [];
  const { toolEvents } = schema;
  const rows = await db
    .select()
    .from(toolEvents)
    .where(
      type
        ? and(eq(toolEvents.tool_id, toolId), eq(toolEvents.type, type))
        : eq(toolEvents.tool_id, toolId)
    )
    .orderBy(desc(toolEvents.detected_at));
  return rows;
}

export interface ToolHealthDetails {
  starDelta: number | null;
  lastCommitAt: string | null;
}

export interface ToolTrajectoryPoint {
  recorded_at: string;
  health_score: number;
}

export async function getToolTrajectory(toolId: string, limit = 6): Promise<ToolTrajectoryPoint[]> {
  const db = getDb();
  if (!db) return [];
  const { toolSnapshots } = schema;
  const rows = await db
    .select({ recorded_at: toolSnapshots.recorded_at, health_score: toolSnapshots.health_score })
    .from(toolSnapshots)
    .where(and(eq(toolSnapshots.tool_id, toolId), isNotNull(toolSnapshots.health_score)))
    .orderBy(desc(toolSnapshots.recorded_at))
    .limit(limit);
  // Chronological order (oldest first) for sparkline rendering
  return rows.map((r) => ({ recorded_at: r.recorded_at, health_score: r.health_score! })).reverse();
}

export async function getToolHealthDetails(
  toolId: string,
  currentStars: number | null
): Promise<ToolHealthDetails> {
  const db = getDb();
  if (!db) return { starDelta: null, lastCommitAt: null };
  const { toolSnapshots } = schema;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [latest, historical] = await Promise.all([
    db
      .select({ last_commit_at: toolSnapshots.last_commit_at })
      .from(toolSnapshots)
      .where(eq(toolSnapshots.tool_id, toolId))
      .orderBy(desc(toolSnapshots.recorded_at))
      .limit(1),
    db
      .select({ stars: toolSnapshots.stars })
      .from(toolSnapshots)
      .where(and(eq(toolSnapshots.tool_id, toolId), lte(toolSnapshots.recorded_at, thirtyDaysAgo)))
      .orderBy(desc(toolSnapshots.recorded_at))
      .limit(1),
  ]);

  const oldStars = historical[0]?.stars;
  return {
    starDelta: currentStars != null && oldStars != null ? currentStars - oldStars : null,
    lastCommitAt: latest[0]?.last_commit_at ?? null,
  };
}

const catalogById = new Map(catalog.map((t) => [t.id, t]));

/** Name/category lookup for joining runtime rows (events, usage) to the catalog. */
export function catalogTool(id: string): Tool | undefined {
  return catalogById.get(id);
}

export interface EventDetail extends ToolEvent {
  tool_name: string;
  tool_category: Tool["category"];
}

/** One event joined to its catalog tool, or null if either is missing. */
export async function getEventById(eventId: string): Promise<EventDetail | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const [row] = await db
      .select()
      .from(schema.toolEvents)
      .where(eq(schema.toolEvents.id, eventId));
    const tool = row && catalogTool(row.tool_id);
    if (!row || !tool) return null;
    return { ...row, tool_name: tool.name, tool_category: tool.category };
  } catch {
    return null;
  }
}
