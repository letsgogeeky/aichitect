import { and, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import toolsJson from "@/data/tools.json";
import { CATEGORIES, getCategoryColor } from "@/lib/types";
import type { CategoryId, Tool } from "@/lib/types";
import { getTools } from "@/lib/data/tools";

export interface PulseToolRow {
  id: string;
  name: string;
  type: "oss" | "commercial";
  health_score: number | null;
  stars: number | null;
  stars_delta: number | null;
  is_stale: boolean;
  website_url: string | null;
  github_url: string | null;
}

/**
 * Returns tools for a category ranked by health_score desc,
 * enriched with live signals from D1 (falls back to the static catalog).
 */
export async function getCategoryTools(categoryId: CategoryId): Promise<PulseToolRow[]> {
  const allTools = await getTools();
  const categoryTools = allTools.filter((t) => t.category === categoryId);

  const rows: PulseToolRow[] = categoryTools.map((t) => ({
    id: t.id,
    name: t.name,
    type: t.type,
    health_score: t.health_score ?? null,
    stars: t.github_stars ?? null,
    stars_delta: t.stars_delta ?? null,
    is_stale: t.is_stale ?? false,
    website_url: t.website_url,
    github_url: t.github_url,
  }));

  // Sort: health_score desc (nulls last), then stars desc
  rows.sort((a, b) => {
    if (a.health_score == null && b.health_score == null) return (b.stars ?? 0) - (a.stars ?? 0);
    if (a.health_score == null) return 1;
    if (b.health_score == null) return -1;
    return b.health_score - a.health_score;
  });

  return rows;
}

export interface CategoryMomentum {
  category_id: CategoryId;
  label: string;
  color: string;
  tool_count: number;
  tracked_count: number;
  /** Tools with both a current snapshot AND a 30d baseline — what momentum is actually computed from */
  baseline_count: number;
  avg_health_now: number | null;
  avg_health_30d: number | null;
  momentum: number | null;
  at_risk_count: number;
  rising_count: number;
}

function buildEmptyCategories(): CategoryMomentum[] {
  const tools = toolsJson as Tool[];
  return CATEGORIES.map((c) => ({
    category_id: c.id,
    label: c.label,
    color: getCategoryColor(c.id),
    tool_count: tools.filter((t) => t.category === c.id).length,
    tracked_count: 0,
    baseline_count: 0,
    avg_health_now: null,
    avg_health_30d: null,
    momentum: null,
    at_risk_count: 0,
    rising_count: 0,
  }));
}

/**
 * Aggregate 30-day category momentum from tool_snapshots + tool_events.
 * Returns an empty-but-structured list when the DB is unavailable.
 * Safe to call directly from server components — no HTTP round-trip.
 */
export async function getCategoryMomentum(): Promise<CategoryMomentum[]> {
  const db = getDb();
  if (!db) return buildEmptyCategories();

  const tools = toolsJson as Tool[];

  const toolsByCategory = new Map<CategoryId, Tool[]>();
  for (const tool of tools) {
    if (!toolsByCategory.has(tool.category)) toolsByCategory.set(tool.category, []);
    toolsByCategory.get(tool.category)!.push(tool);
  }

  const trackedToolIds = tools.filter((t) => t.github_url).map((t) => t.id);
  if (trackedToolIds.length === 0) return buildEmptyCategories();

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { toolSnapshots: snap, toolEvents: ev } = schema;
  // Latest snapshot per tool via SQLite's bare-column-with-MAX rule (the
  // health_score comes from the row holding MAX(recorded_at)). Filtering to
  // tracked tools happens in JS: D1 caps bound parameters at 100 per query.
  const latestPerTool = (until?: string) =>
    db
      .select({
        tool_id: snap.tool_id,
        health_score: snap.health_score,
        recorded_at: sql<string>`max(${snap.recorded_at})`,
      })
      .from(snap)
      .where(until ? lte(snap.recorded_at, until) : undefined)
      .groupBy(snap.tool_id);

  let latestRows, baselineRows, eventRows;
  try {
    [latestRows, baselineRows, eventRows] = await Promise.all([
      latestPerTool(),
      latestPerTool(thirtyDaysAgo),
      db
        .select({ tool_id: ev.tool_id, type: ev.type })
        .from(ev)
        .where(
          and(
            inArray(ev.type, ["stale_transition", "archived_detected", "star_milestone"]),
            gte(ev.detected_at, thirtyDaysAgo)
          )
        ),
    ]);
  } catch {
    return buildEmptyCategories();
  }

  const tracked = new Set(trackedToolIds);
  const latestByTool = new Map<string, number | null>();
  for (const row of latestRows) {
    if (tracked.has(row.tool_id)) latestByTool.set(row.tool_id, row.health_score);
  }
  const baselineByTool = new Map<string, number | null>();
  for (const row of baselineRows) {
    if (tracked.has(row.tool_id)) baselineByTool.set(row.tool_id, row.health_score);
  }

  const atRiskByTool = new Set<string>();
  const risingByTool = new Set<string>();
  for (const e of eventRows) {
    if (!tracked.has(e.tool_id)) continue;
    if (e.type === "stale_transition" || e.type === "archived_detected")
      atRiskByTool.add(e.tool_id);
    else if (e.type === "star_milestone") risingByTool.add(e.tool_id);
  }

  const results: CategoryMomentum[] = CATEGORIES.map((catMeta) => {
    const categoryTools = toolsByCategory.get(catMeta.id) ?? [];
    const tracked = categoryTools.filter((t) => t.github_url);

    let sumNow = 0,
      countNow = 0,
      sum30d = 0,
      count30d = 0;
    let baselineCount = 0;
    let atRiskCount = 0,
      risingCount = 0;

    for (const tool of tracked) {
      const scoreNow = latestByTool.get(tool.id);
      if (scoreNow != null) {
        sumNow += scoreNow;
        countNow++;
      }

      const score30d = baselineByTool.get(tool.id);
      if (score30d != null) {
        sum30d += score30d;
        count30d++;
      }

      // Baseline count = tools that contribute to the delta (need both sides)
      if (scoreNow != null && score30d != null) baselineCount++;

      if (atRiskByTool.has(tool.id)) atRiskCount++;
      if (risingByTool.has(tool.id)) risingCount++;
    }

    const avgNow = countNow > 0 ? sumNow / countNow : null;
    const avg30d = count30d > 0 ? sum30d / count30d : null;
    const momentum = avgNow != null && avg30d != null ? avgNow - avg30d : null;

    return {
      category_id: catMeta.id,
      label: catMeta.label,
      color: getCategoryColor(catMeta.id),
      tool_count: categoryTools.length,
      tracked_count: tracked.length,
      baseline_count: baselineCount,
      avg_health_now: avgNow != null ? Math.round(avgNow) : null,
      avg_health_30d: avg30d != null ? Math.round(avg30d) : null,
      momentum: momentum != null ? Math.round(momentum) : null,
      at_risk_count: atRiskCount,
      rising_count: risingCount,
    };
  });

  results.sort((a, b) => {
    const aScore = a.momentum ?? (a.avg_health_now != null ? a.avg_health_now - 1000 : null);
    const bScore = b.momentum ?? (b.avg_health_now != null ? b.avg_health_now - 1000 : null);
    if (aScore == null && bScore == null) return 0;
    if (aScore == null) return 1;
    if (bScore == null) return -1;
    return bScore - aScore;
  });

  return results;
}

// ── Latency leaders (AIC-126 follow-up) ──────────────────────────────────────
//
// Top tools by measured TTFT. Source: tools.ttft_p50_ms, populated weekly by
// sync-benchmarks from Artificial Analysis. Zero-valued entries are filtered
// out — AA returns 0 (not null) for unmeasured models and we don't want them
// surfaced as "fastest".

export interface LatencyLeader {
  id: string;
  name: string;
  category: CategoryId;
  ttft_p50_ms: number;
  output_tokens_per_second: number | null;
  provider: string | null;
}

export async function getLatencyLeaders(limit = 8): Promise<LatencyLeader[]> {
  const tools = await getTools();
  return tools
    .filter((t) => !t.archived && t.ttft_p50_ms != null && t.ttft_p50_ms > 0)
    .sort((x, y) => x.ttft_p50_ms! - y.ttft_p50_ms!)
    .slice(0, limit)
    .map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      ttft_p50_ms: t.ttft_p50_ms!,
      output_tokens_per_second: t.output_tokens_per_second ?? null,
      provider: t.provider ?? null,
    }));
}

// ── Active incidents ─────────────────────────────────────────────────────────
//
// Currently-ongoing major-or-worse incidents across all tracked vendors.
// Sourced from tool_incidents (hourly cron). Resolved rows excluded.

export interface ActiveIncident {
  id: string;
  tool_id: string;
  tool_name: string;
  title: string;
  severity: "minor" | "major" | "critical";
  status: string;
  started_at: string;
  scope: string[];
  url: string;
}

export async function getActiveIncidents(limit = 5): Promise<ActiveIncident[]> {
  const db = getDb();
  if (!db) return [];

  const { toolIncidents: inc } = schema;
  const rows = await db
    .select({
      id: inc.id,
      tool_id: inc.tool_id,
      title: inc.title,
      severity: inc.severity,
      status: inc.status,
      started_at: inc.started_at,
      scope: inc.scope,
      url: inc.url,
    })
    .from(inc)
    .where(and(isNull(inc.ended_at), inArray(inc.severity, ["minor", "major", "critical"])))
    .orderBy(desc(inc.started_at))
    .limit(limit)
    .catch(() => []);

  // Enrich with tool name from static catalog (avoids a JOIN round-trip).
  const tools = toolsJson as Tool[];
  const nameById = new Map(tools.map((t) => [t.id, t.name]));
  return rows.map((row) => ({
    ...row,
    severity: row.severity as ActiveIncident["severity"],
    scope: row.scope ?? [],
    tool_name: nameById.get(row.tool_id) ?? row.tool_id,
  }));
}

// ── Per-tool pulse data (for /tool/[toolId]) ──────────────────────────────────

export interface ToolIncident {
  id: string;
  title: string;
  severity: "none" | "minor" | "major" | "critical";
  started_at: string;
  ended_at: string | null;
  url: string;
}

export interface ReliabilitySummary {
  total_90d: number;
  major_or_worse_90d: number;
  ongoing: number;
  last_major_at: string | null;
  recent: ToolIncident[];
}

/**
 * Pure aggregation over a list of incidents (assumed already filtered to the
 * desired time window and ordered newest first). Split out from the fetch so
 * the counting logic is unit-testable without a DB.
 */
export function summarizeIncidents(incidents: ToolIncident[]): ReliabilitySummary {
  const majorOrWorse = incidents.filter((i) => i.severity === "major" || i.severity === "critical");
  return {
    total_90d: incidents.length,
    major_or_worse_90d: majorOrWorse.length,
    ongoing: incidents.filter((i) => i.ended_at === null).length,
    last_major_at: majorOrWorse[0]?.started_at ?? null,
    recent: incidents.slice(0, 3),
  };
}

export async function getToolReliability(toolId: string): Promise<ReliabilitySummary | null> {
  const db = getDb();
  if (!db) return null;

  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const { toolIncidents: inc } = schema;
  try {
    const rows = await db
      .select({
        id: inc.id,
        title: inc.title,
        severity: inc.severity,
        started_at: inc.started_at,
        ended_at: inc.ended_at,
        url: inc.url,
      })
      .from(inc)
      .where(and(eq(inc.tool_id, toolId), gte(inc.started_at, ninetyDaysAgo)))
      .orderBy(desc(inc.started_at));
    return summarizeIncidents(rows as ToolIncident[]);
  } catch {
    return null;
  }
}

export interface BenchmarkPoint {
  recorded_at: string;
  ttft_p50_ms: number | null;
  output_tokens_per_second: number | null;
}

export async function getToolBenchmarkHistory(
  toolId: string,
  limit = 12
): Promise<BenchmarkPoint[]> {
  const db = getDb();
  if (!db) return [];

  const { toolBenchmarkHistory: bh } = schema;
  const rows = await db
    .select({
      recorded_at: bh.recorded_at,
      ttft_p50_ms: bh.ttft_p50_ms,
      output_tokens_per_second: bh.output_tokens_per_second,
    })
    .from(bh)
    .where(eq(bh.tool_id, toolId))
    .orderBy(desc(bh.recorded_at))
    .limit(limit)
    .catch(() => []);
  // Return chronological for a left-to-right sparkline.
  return rows.reverse();
}
