import { describe, it, expect } from "vitest";
import {
  buildSearchIndex,
  latestAdditions,
  popularComparisons,
  searchEntries,
  stacksByCluster,
} from "@/lib/landing";
import type { Relationship, Stack, Tool } from "@/lib/types";

function tool(id: string, extra: Partial<Tool> = {}): Tool {
  return {
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    category: "coding-assistants",
    tagline: `${id} tagline`,
    description: "",
    type: "oss",
    pricing: { free_tier: true, plans: [] },
    github_stars: null,
    slot: "code-editor",
    website_url: null,
    github_url: null,
    use_context: "dev-productivity",
    scope: "ai-native",
    lifecycle_phases: [],
    ...extra,
  } as Tool;
}

function stack(id: string, cluster: Stack["cluster"]): Stack {
  return { id, name: `${id} stack`, cluster, mission: "mission", tools: [] } as unknown as Stack;
}

describe("searchEntries", () => {
  const index = buildSearchIndex(
    [
      tool("cursor"),
      tool("claude-code", {
        name: "Claude Code",
        aliases: { npm: ["@anthropic-ai/claude-code"], pip: [], env_vars: [], config_files: [] },
      }),
      tool("codeium", { archived: true }),
      tool("qdrant", { category: "llm-infra", tagline: "Vector database in Rust" }),
    ],
    [stack("code-review", "ship")],
    (id) => (id === "llm-infra" ? "LLM Infrastructure" : "Coding Assistants")
  );

  it("returns nothing for a blank query", () => {
    expect(searchEntries(index, "   ")).toEqual([]);
  });

  it("ranks name-prefix matches first and sinks archived tools", () => {
    const ids = searchEntries(index, "c").map((e) => e.id);
    expect(ids.indexOf("codeium")).toBeGreaterThan(ids.indexOf("cursor"));
    expect(ids.indexOf("codeium")).toBeGreaterThan(ids.indexOf("claude-code"));
  });

  it("matches word prefixes inside names", () => {
    const ids = searchEntries(index, "code").map((e) => e.id);
    expect(ids).toContain("claude-code");
    expect(ids).not.toContain("cursor");
  });

  it("falls back to taglines and keywords", () => {
    expect(searchEntries(index, "vector").map((e) => e.id)).toContain("qdrant");
    expect(searchEntries(index, "@anthropic").map((e) => e.id)).toContain("claude-code");
  });

  it("includes stacks, tagged by kind", () => {
    const hit = searchEntries(index, "code-review stack").find((e) => e.kind === "stack");
    expect(hit?.id).toBe("code-review");
  });
});

describe("latestAdditions", () => {
  it("returns live tools sharing the newest added_at", () => {
    const res = latestAdditions([
      tool("a", { added_at: "2026-07-24" }),
      tool("b", { added_at: "2026-11-28" }),
      tool("c", { added_at: "2026-11-28", archived: true }),
      tool("d"),
    ]);
    expect(res.date).toBe("2026-11-28");
    expect(res.tools.map((t) => t.id)).toEqual(["b"]);
  });

  it("handles a catalog with no dates", () => {
    expect(latestAdditions([tool("a")])).toEqual({ date: null, tools: [] });
  });
});

describe("popularComparisons", () => {
  it("keeps prominent live pairs and uses each tool once", () => {
    const tools = [
      tool("a", { prominent: true }),
      tool("b", { prominent: true }),
      tool("c", { prominent: true }),
      tool("d", { prominent: true, archived: true }),
      tool("e"),
    ];
    const rels: Relationship[] = [
      { source: "a", target: "b", type: "competes-with" },
      { source: "a", target: "c", type: "competes-with" },
      { source: "a", target: "d", type: "competes-with" },
      { source: "b", target: "e", type: "competes-with" },
      { source: "a", target: "e", type: "integrates-with" },
    ] as Relationship[];
    const pairs = popularComparisons(tools, rels, 5).map(([x, y]) => `${x.id}-${y.id}`);
    expect(pairs).toEqual(["a-b"]);
  });
});

describe("stacksByCluster", () => {
  it("groups in the given order with totals", () => {
    const groups = stacksByCluster(
      [stack("x", "ship"), stack("y", "build"), stack("z", "build")],
      ["build", "ship"],
      1
    );
    expect(groups.map((g) => [g.cluster, g.stacks.map((s) => s.id), g.total])).toEqual([
      ["build", ["y"], 2],
      ["ship", ["x"], 1],
    ]);
  });
});
