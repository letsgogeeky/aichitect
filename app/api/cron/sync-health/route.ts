export const dynamic = "force-dynamic";

import { createHash } from "node:crypto";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/lib/db";
import { getTools } from "@/lib/data/tools";
import { fetchToolGitHubData, type GitHubToolData } from "@/lib/github";
import { selectCrossedMilestones } from "@/lib/healthMilestones";
import type { CostModel, Pricing } from "@/lib/types";

/**
 * Compute a field-level diff between two pricing/cost_model snapshots.
 * Numeric cost_model fields also get a delta_pct for sparkline rendering.
 */
function computePricingDiff(
  oldP: Pricing | null,
  newP: Pricing,
  oldCM: CostModel | null,
  newCM: CostModel | null
): Record<string, { old: unknown; new: unknown; delta_pct?: number }> {
  const diff: Record<string, { old: unknown; new: unknown; delta_pct?: number }> = {};

  if ((oldP?.free_tier ?? null) !== newP.free_tier) {
    diff["pricing.free_tier"] = { old: oldP?.free_tier ?? null, new: newP.free_tier };
  }

  const numericKeys: (keyof CostModel)[] = [
    "input_cost_per_1k_tokens",
    "output_cost_per_1k_tokens",
    "cached_input_cost_per_1k_tokens",
    "cache_write_cost_per_1k_tokens",
    "batch_input_cost_per_1k_tokens",
    "batch_output_cost_per_1k_tokens",
    "cost_per_month_base",
    "cost_per_seat",
    "cost_per_call",
    "cost_per_event",
    "storage_cost_per_gb_month",
    "query_cost_per_million",
    "write_cost_per_million",
    "min_monthly_cost",
  ];

  for (const k of numericKeys) {
    const oldV = oldCM?.[k] ?? null;
    const newV = newCM?.[k] ?? null;
    if (oldV !== newV) {
      const entry: { old: unknown; new: unknown; delta_pct?: number } = { old: oldV, new: newV };
      if (typeof oldV === "number" && typeof newV === "number" && oldV !== 0) {
        entry.delta_pct = ((newV - oldV) / oldV) * 100;
      }
      diff[`cost_model.${k}`] = entry;
    }
  }

  if ((oldCM?.type ?? null) !== (newCM?.type ?? null)) {
    diff["cost_model.type"] = { old: oldCM?.type ?? null, new: newCM?.type ?? null };
  }

  return diff;
}

function computeHealthScore(data: GitHubToolData, prevStars: number | null): number {
  if (data.archived) return 0;

  // Commit recency (40pts)
  const daysSinceCommit =
    (Date.now() - new Date(data.last_commit_at).getTime()) / (1000 * 60 * 60 * 24);
  let recency = 0;
  if (daysSinceCommit <= 7) recency = 40;
  else if (daysSinceCommit <= 30) recency = 30;
  else if (daysSinceCommit <= 90) recency = 15;
  else if (daysSinceCommit <= 180) recency = 5;

  // Stars momentum (30pts) — default 15 when no 30d snapshot exists
  let momentum = 15;
  if (prevStars !== null) {
    if (data.stars > prevStars) momentum = 30;
    else if (data.stars < prevStars) momentum = 0;
    else momentum = 15;
  }

  // Issue health (20pts)
  const issueRatio = data.open_issues / Math.max(data.stars, 1);
  let issueScore = 0;
  if (issueRatio < 0.01) issueScore = 20;
  else if (issueRatio < 0.05) issueScore = 15;
  else if (issueRatio < 0.1) issueScore = 10;
  else if (issueRatio < 0.2) issueScore = 5;

  // Forks bonus (10pts)
  let forksScore = 0;
  if (data.forks > 100) forksScore = 10;
  else if (data.forks > 10) forksScore = 5;

  return Math.min(100, Math.max(0, recency + momentum + issueScore + forksScore));
}

async function insertEvent(db: Db, event: typeof schema.toolEvents.$inferInsert, label: string) {
  try {
    await db.insert(schema.toolEvents).values(event);
    return true;
  } catch (err) {
    console.error(`[sync-health] ✗ ${label} — ${event.type} event failed:`, err);
    return false;
  }
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("Authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  if (!db) return Response.json({ error: "D1 binding (DB) unavailable" }, { status: 500 });

  if (!process.env.GITHUB_TOKEN) {
    console.warn(
      "[sync-health] ⚠ GITHUB_TOKEN not set — running unauthenticated (60 req/hr limit). Only ~60 tools will sync per run."
    );
  }

  const startTime = Date.now();
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { toolSnapshots: snap, toolEvents: ev, toolPricingHistory: ph } = schema;

  // Catalog tools with live signals overlaid; skip ones synced in the last hour.
  const allTools = await getTools();
  const tools = allTools.filter(
    (t) => t.github_url && (!t.last_synced_at || t.last_synced_at < oneHourAgo)
  );

  console.log(`[sync-health] Starting run — ${tools.length} tools with GitHub URLs`);

  let processed = 0;
  let skipped = 0;
  let errors = 0;
  let eventsWritten = 0;

  for (const tool of tools) {
    const {
      data: ghData,
      error: fetchError,
      rateLimitRemaining,
    } = await fetchToolGitHubData(tool.github_url!);

    if (fetchError === "rate_limited") {
      console.error(
        `[sync-health] ✗ Rate limit exhausted after ${processed} tools — aborting run. Set GITHUB_TOKEN for 5,000 req/hr.`
      );
      break;
    }

    if (fetchError === "unauthorized") {
      console.error(
        `[sync-health] ✗ GITHUB_TOKEN rejected (401) on first call — aborting run. Rotate the PAT with \`wrangler secret put GITHUB_TOKEN\`.`
      );
      return Response.json(
        { error: "github_token_unauthorized", processed, skipped, errors },
        { status: 500 }
      );
    }

    if (!ghData) {
      console.log(
        `[sync-health] ✗ ${tool.name} — skipped (${fetchError ?? "unknown"}${rateLimitRemaining !== undefined ? `, remaining: ${rateLimitRemaining}` : ""})`
      );
      skipped++;
      continue;
    }

    // Snapshot closest to 30 days ago (stars momentum) and the most recent one
    // (star milestone crossings).
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const [[prevSnapshot], [latestSnapshot]] = await Promise.all([
      db
        .select({ stars: snap.stars })
        .from(snap)
        .where(and(eq(snap.tool_id, tool.id), lte(snap.recorded_at, thirtyDaysAgo)))
        .orderBy(desc(snap.recorded_at))
        .limit(1),
      db
        .select({ stars: snap.stars })
        .from(snap)
        .where(eq(snap.tool_id, tool.id))
        .orderBy(desc(snap.recorded_at))
        .limit(1),
    ]);

    const prevStars = prevSnapshot?.stars ?? null;
    const starsDelta = prevStars !== null ? ghData.stars - prevStars : null;
    const healthScore = computeHealthScore(ghData, prevStars);

    const daysSinceCommit =
      (Date.now() - new Date(ghData.last_commit_at).getTime()) / (1000 * 60 * 60 * 24);
    const isStale = ghData.archived || daysSinceCommit > 90;
    const now = new Date().toISOString();

    // ── Transition events ──────────────────────────────────────────────────

    // Health score change (≥10 point swing)
    const oldScore = tool.health_score ?? null;
    if (oldScore !== null && Math.abs(healthScore - oldScore) >= 10) {
      const ok = await insertEvent(
        db,
        {
          tool_id: tool.id,
          type: "health_score_change",
          metadata: {
            old_score: oldScore,
            new_score: healthScore,
            delta: healthScore - oldScore,
            stars_delta: starsDelta,
            days_since_commit: Math.floor(daysSinceCommit),
            was_stale: tool.is_stale ?? false,
            is_stale: isStale,
          },
        },
        tool.name
      );
      if (ok) eventsWritten++;
    }

    // Stale transition (false → true)
    if (!tool.is_stale && isStale) {
      const ok = await insertEvent(
        db,
        {
          tool_id: tool.id,
          type: "stale_transition",
          metadata: { archived: ghData.archived, days_since_commit: Math.floor(daysSinceCommit) },
        },
        tool.name
      );
      if (ok) {
        eventsWritten++;
        console.log(`[sync-health] ⚠ ${tool.name} — stale transition detected`);
      }
    }

    // Archived transition — only fire once ever
    if (ghData.archived) {
      const [existing] = await db
        .select({ id: ev.id })
        .from(ev)
        .where(and(eq(ev.tool_id, tool.id), eq(ev.type, "archived_detected")))
        .limit(1);
      if (!existing) {
        const ok = await insertEvent(
          db,
          { tool_id: tool.id, type: "archived_detected", metadata: {} },
          tool.name
        );
        if (ok) {
          eventsWritten++;
          console.log(`[sync-health] 🗄 ${tool.name} — archived on GitHub`);
        }
      }
    }

    // Star milestone crossings — fire once per milestone, using the most recent
    // snapshot as baseline. One batched insert per tool.
    const crossedMilestones = selectCrossedMilestones(latestSnapshot?.stars ?? null, ghData.stars);
    if (crossedMilestones.length > 0) {
      try {
        await db.insert(ev).values(
          crossedMilestones.map((milestone) => ({
            tool_id: tool.id,
            type: "star_milestone",
            metadata: { milestone, stars: ghData.stars },
          }))
        );
        eventsWritten += crossedMilestones.length;
        for (const m of crossedMilestones) {
          console.log(`[sync-health] ⭐ ${tool.name} — crossed ${m.toLocaleString()} stars`);
        }
      } catch (err) {
        console.error(`[sync-health] ✗ ${tool.name} — star_milestone batch failed:`, err);
      }
    }

    // ── Snapshot + signals ─────────────────────────────────────────────────

    try {
      await db.batch([
        db.insert(snap).values({
          tool_id: tool.id,
          stars: ghData.stars,
          last_commit_at: ghData.last_commit_at,
          open_issues: ghData.open_issues,
          forks: ghData.forks,
          archived: ghData.archived,
          health_score: healthScore,
          stars_delta: starsDelta,
        }),
        db
          .insert(schema.toolSignals)
          .values({
            tool_id: tool.id,
            github_stars: ghData.stars,
            stars_delta: starsDelta,
            health_score: healthScore,
            is_stale: isStale,
            repo_archived: ghData.archived,
            last_synced_at: now,
          })
          .onConflictDoUpdate({
            target: schema.toolSignals.tool_id,
            set: {
              github_stars: ghData.stars,
              stars_delta: starsDelta,
              health_score: healthScore,
              is_stale: isStale,
              repo_archived: ghData.archived,
              last_synced_at: now,
              updated_at: now,
            },
          }),
      ]);
    } catch (err) {
      console.error(`[sync-health] ✗ ${tool.name} — snapshot/signals write failed:`, err);
      errors++;
      continue;
    }

    const starsDisplay =
      ghData.stars >= 1000 ? `${(ghData.stars / 1000).toFixed(0)}k` : String(ghData.stars);
    const deltaDisplay =
      starsDelta !== null ? ` (${starsDelta >= 0 ? "+" : ""}${starsDelta} vs 30d)` : "";
    const dayLabel =
      Math.floor(daysSinceCommit) === 1 ? "1d ago" : `${Math.floor(daysSinceCommit)}d ago`;
    console.log(
      `[sync-health] ✓ ${tool.name} (score: ${healthScore}, stars: ${starsDisplay}${deltaDisplay}, last_commit: ${dayLabel})`
    );
    processed++;
  }

  // ── Pricing change detection ──────────────────────────────────────────────
  // Pricing comes from the catalog JSON (cost_model overlaid with live
  // benchmark prices); the last-seen hash lives in tool_signals.

  const hashes = new Map(
    (
      await db
        .select({
          tool_id: schema.toolSignals.tool_id,
          pricing_hash: schema.toolSignals.pricing_hash,
        })
        .from(schema.toolSignals)
    ).map((r) => [r.tool_id, r.pricing_hash])
  );

  let pricingChecked = 0;
  let pricingChanged = 0;

  for (const tool of allTools) {
    const costModel = tool.cost_model ?? null;
    // Hash covers both fields — any change to pricing tiers or cost model triggers an event
    const newHash = createHash("sha256")
      .update(JSON.stringify({ pricing: tool.pricing, cost_model: costModel }))
      .digest("hex");
    const oldHash = hashes.get(tool.id) ?? null;

    try {
      if (oldHash === null) {
        // First sight — bank the baseline snapshot in history (no diff, no event)
        // so trend queries always have a t=0 point.
        await db.batch([
          db.insert(ph).values({
            tool_id: tool.id,
            pricing: tool.pricing,
            cost_model: costModel,
            pricing_hash: newHash,
            diff: null,
          }),
          db
            .insert(schema.toolSignals)
            .values({ tool_id: tool.id, pricing_hash: newHash })
            .onConflictDoUpdate({
              target: schema.toolSignals.tool_id,
              set: { pricing_hash: newHash },
            }),
        ]);
      } else if (oldHash !== newHash) {
        const [prevHistory] = await db
          .select({ pricing: ph.pricing, cost_model: ph.cost_model })
          .from(ph)
          .where(eq(ph.tool_id, tool.id))
          .orderBy(desc(ph.recorded_at))
          .limit(1);
        const oldPricing = (prevHistory?.pricing as Pricing | undefined) ?? null;
        const oldCostModel = (prevHistory?.cost_model as CostModel | undefined) ?? null;
        const diff = computePricingDiff(oldPricing, tool.pricing, oldCostModel, costModel);

        await db.batch([
          db.insert(ev).values({
            tool_id: tool.id,
            type: "pricing_change",
            old_hash: oldHash,
            new_hash: newHash,
            metadata: {
              old_pricing: oldPricing,
              new_pricing: tool.pricing,
              old_cost_model: oldCostModel,
              new_cost_model: costModel,
              diff,
            },
          }),
          db.insert(ph).values({
            tool_id: tool.id,
            pricing: tool.pricing,
            cost_model: costModel,
            pricing_hash: newHash,
            diff,
          }),
          db
            .update(schema.toolSignals)
            .set({ pricing_hash: newHash })
            .where(eq(schema.toolSignals.tool_id, tool.id)),
        ]);
        const changedFieldCount = Object.keys(diff).length;
        console.log(
          `[sync-health] pricing change detected: ${tool.name} (${changedFieldCount} field${changedFieldCount === 1 ? "" : "s"})`
        );
        pricingChanged++;
        eventsWritten++;
      }
    } catch (err) {
      console.error(`[sync-health] pricing ✗ ${tool.name}:`, err);
    }
    pricingChecked++;
  }
  console.log(`[sync-health] pricing — checked: ${pricingChecked}, changed: ${pricingChanged}`);

  const duration_ms = Date.now() - startTime;
  console.log(
    `[sync-health] Done — processed: ${processed}, skipped: ${skipped}, errors: ${errors}, events: ${eventsWritten}, duration: ${duration_ms}ms`
  );

  return Response.json({
    processed,
    skipped,
    errors,
    events_written: eventsWritten,
    pricing_checked: pricingChecked,
    pricing_changed: pricingChanged,
    duration_ms,
  });
}
