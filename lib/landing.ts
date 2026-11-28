import type { Relationship, Stack, StackCluster, Tool } from "@/lib/types";

/** Slim tool shape shipped to the client-side landing search. */
export interface SearchEntry {
  kind: "tool" | "stack";
  id: string;
  name: string;
  /** One-line context shown under the name (tagline or stack mission). */
  hint: string;
  /** Category id for tools, cluster id for stacks — drives the colored dot. */
  group: string;
  /** Extra lowercase tokens to match on (aliases, category label). */
  keywords: string;
  archived: boolean;
}

export function buildSearchIndex(
  tools: Tool[],
  stacks: Stack[],
  categoryLabel: (id: string) => string
): SearchEntry[] {
  const toolEntries: SearchEntry[] = tools.map((t) => ({
    kind: "tool",
    id: t.id,
    name: t.name,
    hint: t.tagline,
    group: t.category,
    keywords: [
      categoryLabel(t.category),
      ...(t.aliases?.npm ?? []),
      ...(t.aliases?.pip ?? []),
      t.provider ?? "",
    ]
      .join(" ")
      .toLowerCase(),
    archived: Boolean(t.archived),
  }));
  const stackEntries: SearchEntry[] = stacks.map((s) => ({
    kind: "stack",
    id: s.id,
    name: s.name,
    hint: s.mission,
    group: s.cluster,
    keywords: [...(s.tags ?? []), ...(s.use_cases ?? [])].join(" ").toLowerCase(),
    archived: false,
  }));
  return [...toolEntries, ...stackEntries];
}

/**
 * Rank entries for a query. Name matches beat keyword matches beat hint
 * matches; archived tools sink below live ones at equal relevance. Returns at
 * most `limit` results, or none for a blank query.
 */
export function searchEntries(entries: SearchEntry[], query: string, limit = 8): SearchEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: { entry: SearchEntry; score: number }[] = [];
  for (const entry of entries) {
    const name = entry.name.toLowerCase();
    let score = 0;
    if (name === q || entry.id === q) score = 100;
    else if (name.startsWith(q)) score = 80;
    else if (name.split(/[\s/().-]+/).some((w) => w.startsWith(q))) score = 60;
    else if (name.includes(q)) score = 50;
    else if (entry.keywords.split(/\s+/).some((w) => w.startsWith(q))) score = 35;
    else if (entry.hint.toLowerCase().includes(q)) score = 20;
    if (score === 0) continue;
    if (entry.archived) score -= 15;
    if (entry.kind === "stack") score -= 5;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return scored.slice(0, limit).map((s) => s.entry);
}

/** Tools carrying the most recent `added_at` date — the latest catalog batch. */
export function latestAdditions(tools: Tool[], limit = 12): { date: string | null; tools: Tool[] } {
  const live = tools.filter((t) => !t.archived && t.added_at);
  const date = live.reduce<string | null>(
    (max, t) => (max === null || t.added_at! > max ? t.added_at! : max),
    null
  );
  if (!date) return { date: null, tools: [] };
  return { date, tools: live.filter((t) => t.added_at === date).slice(0, limit) };
}

/**
 * Head-to-head pairs worth comparing: competes-with edges between two live,
 * prominent tools, ranked by how connected both tools are in the graph.
 * Each tool appears in at most one pair so the shortlist stays varied.
 */
export function popularComparisons(
  tools: Tool[],
  relationships: Relationship[],
  limit = 4
): [Tool, Tool][] {
  const byId = new Map(tools.map((t) => [t.id, t]));
  const degree = new Map<string, number>();
  for (const r of relationships) {
    degree.set(r.source, (degree.get(r.source) ?? 0) + 1);
    degree.set(r.target, (degree.get(r.target) ?? 0) + 1);
  }
  const candidates = relationships
    .filter((r) => r.type === "competes-with")
    .map((r) => [byId.get(r.source), byId.get(r.target)] as const)
    .filter(
      (pair): pair is readonly [Tool, Tool] =>
        Boolean(pair[0] && pair[1]) && pair.every((t) => t!.prominent && !t!.archived)
    )
    .map((pair) => ({
      pair,
      score: (degree.get(pair[0].id) ?? 0) + (degree.get(pair[1].id) ?? 0),
    }))
    .sort((a, b) => b.score - a.score);

  const used = new Set<string>();
  const result: [Tool, Tool][] = [];
  for (const { pair } of candidates) {
    if (used.has(pair[0].id) || used.has(pair[1].id)) continue;
    used.add(pair[0].id);
    used.add(pair[1].id);
    result.push([pair[0], pair[1]]);
    if (result.length === limit) break;
  }
  return result;
}

/** Group stacks by cluster, preserving the clusters' canonical order. */
export function stacksByCluster(
  stacks: Stack[],
  clusterOrder: StackCluster[],
  perCluster = 3
): { cluster: StackCluster; stacks: Stack[]; total: number }[] {
  return clusterOrder.map((cluster) => {
    const inCluster = stacks.filter((s) => s.cluster === cluster);
    return { cluster, stacks: inCluster.slice(0, perCluster), total: inCluster.length };
  });
}
