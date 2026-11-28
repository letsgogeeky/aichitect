export const dynamic = "force-dynamic";

/**
 * AIC-126 — Weekly cron: sync latency and pricing from Artificial Analysis.
 *
 * Calls the AA /data/llms/models endpoint (1 request, free-tier safe) and
 * updates ttft/throughput + cost_model + benchmark_synced_at (tool_signals) for every tool
 * covered by AA_TOOL_SLUG_MAP.
 *
 * Authorization: worker.ts's scheduled() sends `Authorization: Bearer ${CRON_SECRET}`.
 * Schedule: weekly — see wrangler.jsonc triggers.crons (Mondays 03:00 UTC).
 *
 * Attribution: pages displaying AA data must credit Artificial Analysis.
 * Rate limit: 1,000 req/day on the free tier; this route makes exactly 1 call.
 */

import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { upsertSignals } from "@/lib/db/signals";
import { catalogTool } from "@/lib/data/tools";
import {
  fetchAAModels,
  resolveModelBySlug,
  aaToLatencyMs,
  aaToInputCostPer1k,
  AA_TOOL_SLUG_MAP,
} from "@/lib/artificialanalysis";
import type { CostModel } from "@/lib/types";

export async function GET(request: Request) {
  const authHeader = request.headers.get("Authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  if (!db) return Response.json({ error: "D1 binding (DB) unavailable" }, { status: 500 });
  const { toolBenchmarkHistory: bh, toolSignals } = schema;

  // ── 1. Fetch all AA models (single API call) ───────────────────────────────

  const { models, error: fetchError, rateLimitRemaining } = await fetchAAModels();

  if (fetchError === "missing_key") {
    return Response.json({ error: "ARTIFICIAL_ANALYSIS_API_KEY is not set" }, { status: 500 });
  }
  if (fetchError === "rate_limited") {
    console.warn("[sync-benchmarks] AA rate limit hit — skipping this run");
    return Response.json({ skipped: true, reason: "rate_limited" }, { status: 200 });
  }
  if (!models) {
    return Response.json({ error: "Failed to fetch AA models" }, { status: 502 });
  }

  console.log(
    `[sync-benchmarks] Fetched ${models.length} AA models. Rate limit remaining: ${rateLimitRemaining ?? "unknown"}`
  );

  // ── 2. Resolve and update each covered tool ────────────────────────────────

  const now = new Date().toISOString();
  const results: {
    toolId: string;
    modelSlug: string;
    status: "updated" | "no_data";
    latencyMs?: number | null;
    inputCostPer1k?: number | null;
  }[] = [];

  for (const [toolId, modelSlug] of Object.entries(AA_TOOL_SLUG_MAP)) {
    const model = resolveModelBySlug(models, modelSlug);

    if (!model) {
      console.warn(`[sync-benchmarks] Slug not found in AA: ${modelSlug} (tool: ${toolId})`);
      results.push({ toolId, modelSlug, status: "no_data" });
      continue;
    }

    const ttftMs = aaToLatencyMs(model.median_time_to_first_token_seconds);
    const throughput =
      model.median_output_tokens_per_second != null
        ? Math.round(model.median_output_tokens_per_second)
        : null;
    const inputCostPer1k = aaToInputCostPer1k(model.pricing.price_1m_input_tokens);
    const outputCostPer1k = aaToInputCostPer1k(model.pricing.price_1m_output_tokens);

    // Build the cost_model update only when AA has pricing data
    const costModelPatch: Partial<CostModel> | null =
      inputCostPer1k !== null || outputCostPer1k !== null
        ? {
            type: "per_token",
            ...(inputCostPer1k !== null && { input_cost_per_1k_tokens: inputCostPer1k }),
            ...(outputCostPer1k !== null && { output_cost_per_1k_tokens: outputCostPer1k }),
          }
        : null;

    // Merge onto the current cost_model (live signal if any, else catalog) to
    // preserve pricing_url, free_tier_limit, cached/batch prices, etc. — those
    // aren't in the AA feed yet.
    const [signal] = await db
      .select({ cost_model: toolSignals.cost_model })
      .from(toolSignals)
      .where(eq(toolSignals.tool_id, toolId));
    const baseCostModel = signal?.cost_model ?? catalogTool(toolId)?.cost_model ?? null;
    const mergedCostModel = costModelPatch
      ? ({ ...(baseCostModel ?? {}), ...costModelPatch } as CostModel)
      : undefined;

    try {
      await upsertSignals(db, toolId, {
        benchmark_synced_at: now,
        ...(ttftMs !== null && { ttft_p50_ms: ttftMs }),
        ...(throughput !== null && { output_tokens_per_second: throughput }),
        ...(mergedCostModel && { cost_model: mergedCostModel }),
      });
    } catch (err) {
      console.error(`[sync-benchmarks] Failed to update ${toolId}:`, err);
      continue;
    }

    // ── Bank a benchmark_history row + detect WoW drift ──────────────────────

    const ttfaMs = aaToLatencyMs(model.median_time_to_first_answer_token);
    const [prevBenchmark] = await db
      .select({
        ttft_p50_ms: bh.ttft_p50_ms,
        output_tokens_per_second: bh.output_tokens_per_second,
      })
      .from(bh)
      .where(eq(bh.tool_id, toolId))
      .orderBy(desc(bh.recorded_at))
      .limit(1);

    const oldTtft: number | null = prevBenchmark?.ttft_p50_ms ?? null;
    const oldThroughput: number | null = prevBenchmark?.output_tokens_per_second ?? null;

    try {
      await db.insert(bh).values({
        tool_id: toolId,
        ttft_p50_ms: ttftMs,
        output_tokens_per_second: throughput,
        ttfa_p50_ms: ttfaMs,
        input_cost_per_1k: inputCostPer1k,
        output_cost_per_1k: outputCostPer1k,
        model_slug: modelSlug,
      });
    } catch (err) {
      console.error(`[sync-benchmarks] history insert ✗ ${toolId}:`, err);
    }

    // Fire benchmark_drift event when WoW change is significant. TTFT is
    // noisier than throughput, so use a higher threshold there.
    const ttftDeltaPct =
      oldTtft != null && ttftMs != null && oldTtft > 0
        ? ((ttftMs - oldTtft) / oldTtft) * 100
        : null;
    const throughputDeltaPct =
      oldThroughput != null && throughput != null && oldThroughput > 0
        ? ((throughput - oldThroughput) / oldThroughput) * 100
        : null;

    const ttftDrifted = ttftDeltaPct != null && Math.abs(ttftDeltaPct) >= 15;
    const throughputDrifted = throughputDeltaPct != null && Math.abs(throughputDeltaPct) >= 10;

    if (ttftDrifted || throughputDrifted) {
      try {
        await db.insert(schema.toolEvents).values({
          tool_id: toolId,
          type: "benchmark_drift",
          metadata: {
            ttft_delta_pct: ttftDeltaPct,
            throughput_delta_pct: throughputDeltaPct,
            old_ttft_ms: oldTtft,
            new_ttft_ms: ttftMs,
            old_throughput: oldThroughput,
            new_throughput: throughput,
            model_slug: modelSlug,
          },
        });
        console.log(
          `[sync-benchmarks] drift: ${toolId} ttft ${ttftDeltaPct?.toFixed(1) ?? "—"}% / throughput ${throughputDeltaPct?.toFixed(1) ?? "—"}%`
        );
      } catch (err) {
        console.error(`[sync-benchmarks] drift event ✗ ${toolId}:`, err);
      }
    }

    results.push({ toolId, modelSlug, status: "updated", latencyMs: ttftMs, inputCostPer1k });
    console.log(
      `[sync-benchmarks] ${toolId} (${modelSlug}): ttft=${ttftMs}ms, throughput=${throughput}tok/s, input=$${inputCostPer1k}/1k`
    );
  }

  const updated = results.filter((r) => r.status === "updated").length;
  const noData = results.filter((r) => r.status === "no_data").length;

  console.log(`[sync-benchmarks] Done. ${updated} updated, ${noData} no AA data.`);
  return Response.json({ updated, noData, rateLimitRemaining, results });
}
