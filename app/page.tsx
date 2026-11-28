import Link from "next/link";
import toolsJson from "@/data/tools.json";
import stacksJson from "@/data/stacks.json";
import relationshipsJson from "@/data/relationships.json";
import { FindMyStackButton } from "@/components/ui/StackQuizModal";
import { CATEGORIES, STACK_CLUSTERS, getCategoryColor } from "@/lib/types";
import type { CategoryId, Relationship, Stack, Tool } from "@/lib/types";
import {
  buildSearchIndex,
  latestAdditions,
  popularComparisons,
  stacksByCluster,
} from "@/lib/landing";
import HeroSearch from "./_landing/HeroSearch";
import IntentGrid from "./_landing/IntentGrid";
import StackClusters from "./_landing/StackClusters";
import CatalogChanges from "./_landing/CatalogChanges";
import CategoryIndex from "./_landing/CategoryIndex";
import LandingFooter from "./_landing/LandingFooter";

const tools = toolsJson as Tool[];
const stacks = stacksJson as Stack[];
const relationships = relationshipsJson as Relationship[];

// Accent colors for stack clusters in search results (tools use category colors).
const CLUSTER_COLOR: Record<string, string> = {
  build: "#00d4aa",
  automate: "#ff6b6b",
  ship: "#8e80ff",
  comply: "#fdcb6e",
  understand: "#26de81",
};

export default function LandingPage() {
  const liveTools = tools.filter((t) => !t.archived);
  const retired = tools.filter((t) => t.archived).sort((a, b) => a.name.localeCompare(b.name));
  const toolsById = new Map(tools.map((t) => [t.id, t]));
  const labelFor = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;

  const searchIndex = buildSearchIndex(tools, stacks, labelFor);
  const groupColors: Record<string, string> = { ...CLUSTER_COLOR };
  for (const c of CATEGORIES) groupColors[c.id] = getCategoryColor(c.id as CategoryId);

  const comparisons = popularComparisons(tools, relationships, 3);
  const suggestions = [
    { label: "Vector databases", href: "/category/llm-infra" },
    { label: "Coding agents", href: "/category/coding-assistants" },
    { label: "MCP servers", href: "/category/mcp" },
    { label: "Observability", href: "/category/observability" },
    { label: "Voice agents", href: "/category/voice-ai" },
  ];

  return (
    <div
      className="min-h-screen overflow-x-hidden"
      style={{ background: "var(--bg)", color: "var(--text-primary)" }}
    >
      {/* ── Hero: search first, two clear next steps ── */}
      <section className="relative px-4 sm:px-6 pt-16 sm:pt-24 pb-14 text-center">
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              "radial-gradient(ellipse 900px 420px at 50% 0%, #7c6bff14 0%, transparent 70%)",
          }}
        />
        <div className="relative">
          <h1 className="text-[clamp(30px,5.5vw,60px)] font-extrabold tracking-[-0.03em] leading-[1.08] max-w-[820px] mx-auto mb-5">
            Pick your AI stack.{" "}
            <span
              className="whitespace-nowrap"
              style={{
                background: "linear-gradient(135deg, #8e80ff, #00d4aa)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              Know why.
            </span>
          </h1>
          <p
            className="text-[clamp(15px,2vw,18px)] leading-relaxed max-w-[620px] mx-auto mb-8"
            style={{ color: "var(--text-secondary)" }}
          >
            {liveTools.length} live AI tools and {stacks.length} curated stacks, each choice
            explained: what fits, what to skip, and when to move on.
          </p>

          <HeroSearch entries={searchIndex} groupColors={groupColors} suggestions={suggestions} />

          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <FindMyStackButton />
            <Link
              href="/genome"
              className="inline-flex items-center h-[46px] px-6 rounded-[10px] text-sm font-medium"
              style={{
                background: "var(--btn)",
                border: "1px solid var(--btn-border)",
                color: "var(--text-primary)",
              }}
            >
              Check my existing stack
            </Link>
          </div>
          <p className="text-xs mt-4" style={{ color: "var(--text-muted)" }}>
            Free and open source · no sign-up needed · catalog refreshed{" "}
            {latestAdditions(tools).date ?? "regularly"}
          </p>
        </div>
      </section>

      <IntentGrid
        stackCount={stacks.length}
        liveToolCount={liveTools.length}
        comparisons={comparisons}
      />
      <StackClusters
        groups={stacksByCluster(
          stacks,
          STACK_CLUSTERS.map((c) => c.id),
          3
        )}
        toolsById={toolsById}
        stackCount={stacks.length}
      />
      <CatalogChanges added={latestAdditions(tools, 16)} retired={retired} />
      <CategoryIndex liveTools={liveTools} />
      <LandingFooter />
    </div>
  );
}
