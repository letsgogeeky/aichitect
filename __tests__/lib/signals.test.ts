import { describe, it, expect } from "vitest";
import { applySignals, type ToolSignalRow } from "@/lib/data/signals";
import type { Tool } from "@/lib/types";

function tool(id: string, extra: Partial<Tool> = {}): Tool {
  return { id, name: id, github_stars: 100, archived: false, ...extra } as Tool;
}

function signal(tool_id: string, extra: Partial<ToolSignalRow> = {}): ToolSignalRow {
  return {
    tool_id,
    github_stars: null,
    stars_delta: null,
    health_score: null,
    is_stale: null,
    repo_archived: null,
    last_synced_at: null,
    pricing_hash: null,
    ttft_p50_ms: null,
    output_tokens_per_second: null,
    cost_model: null,
    benchmark_synced_at: null,
    updated_at: "2026-11-28T00:00:00.000Z",
    ...extra,
  };
}

describe("applySignals", () => {
  it("returns catalog tools untouched when there are no signals", () => {
    const tools = [tool("a")];
    expect(applySignals(tools, [])).toBe(tools);
  });

  it("overlays non-null signal values and keeps catalog values for nulls", () => {
    const [a] = applySignals([tool("a")], [signal("a", { github_stars: 250, health_score: 80 })]);
    expect(a.github_stars).toBe(250);
    expect(a.health_score).toBe(80);
    expect(a.ttft_p50_ms).toBeNull();
  });

  it("archives a tool when GitHub reports the repo archived, and never un-archives", () => {
    const [a, b] = applySignals(
      [tool("a"), tool("b", { archived: true })],
      [signal("a", { repo_archived: true }), signal("b", { repo_archived: false })]
    );
    expect(a.archived).toBe(true);
    expect(b.archived).toBe(true);
  });

  it("ignores signals for tools not in the catalog", () => {
    const out = applySignals([tool("a")], [signal("ghost", { github_stars: 1 })]);
    expect(out.map((t) => t.id)).toEqual(["a"]);
  });
});
