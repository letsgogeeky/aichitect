import type { Tool } from "@/lib/types";
import type { toolSignals } from "@/lib/db/schema";

export type ToolSignalRow = typeof toolSignals.$inferSelect;

/**
 * Overlay cron-computed signals (D1 `tool_signals`) onto catalog tools from
 * data/tools.json. Only non-null signal values win, so a tool the crons have
 * never touched reads exactly as the JSON describes it. `archived` stays the
 * curated JSON value OR'd with GitHub's archive flag, so an upstream archive
 * hides a tool even before the catalog is edited.
 */
export function applySignals(tools: Tool[], signals: ToolSignalRow[]): Tool[] {
  if (signals.length === 0) return tools;
  const byId = new Map(signals.map((s) => [s.tool_id, s]));
  return tools.map((tool) => {
    const s = byId.get(tool.id);
    if (!s) return tool;
    return {
      ...tool,
      github_stars: s.github_stars ?? tool.github_stars,
      stars_delta: s.stars_delta ?? tool.stars_delta ?? null,
      health_score: s.health_score ?? tool.health_score ?? null,
      is_stale: s.is_stale ?? tool.is_stale ?? null,
      last_synced_at: s.last_synced_at ?? tool.last_synced_at ?? null,
      ttft_p50_ms: s.ttft_p50_ms ?? tool.ttft_p50_ms ?? null,
      output_tokens_per_second: s.output_tokens_per_second ?? tool.output_tokens_per_second ?? null,
      cost_model: s.cost_model ?? tool.cost_model,
      archived: Boolean(tool.archived || s.repo_archived),
    };
  });
}
