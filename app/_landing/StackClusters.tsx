import Link from "next/link";
import type { Stack, Tool } from "@/lib/types";
import { STACK_CLUSTERS, getCategoryColor } from "@/lib/types";
import SectionHeader from "./SectionHeader";

interface Props {
  groups: { cluster: Stack["cluster"]; stacks: Stack[]; total: number }[];
  toolsById: Map<string, Tool>;
  stackCount: number;
}

const COMPLEXITY_LABEL: Record<string, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export default function StackClusters({ groups, toolsById, stackCount }: Props) {
  return (
    <section className="max-w-[1100px] mx-auto px-4 sm:px-6 pb-16">
      <SectionHeader
        eyebrow="Curated stacks"
        title="Pick the situation closest to yours"
        action={{ label: `All ${stackCount} stacks`, href: "/stacks" }}
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {groups.map(({ cluster, stacks, total }) => {
          const meta = STACK_CLUSTERS.find((c) => c.id === cluster)!;
          return (
            <div key={cluster} className="flex flex-col gap-2">
              <Link href={`/stacks?cluster=${cluster}`} className="group mb-1">
                <span
                  className="block text-sm font-semibold group-hover:underline"
                  style={{ color: "var(--text-primary)" }}
                >
                  {meta.label}
                </span>
                <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
                  {meta.tagline} · {total} stacks
                </span>
              </Link>
              {stacks.map((s) => (
                <Link
                  key={s.id}
                  href={`/stacks/${s.id}`}
                  className="block rounded-lg p-3 transition-colors hover:border-[var(--accent)]"
                  style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
                >
                  <span
                    className="block text-[13px] font-semibold leading-snug"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {s.name}
                  </span>
                  <span
                    className="text-xs leading-snug mt-1 line-clamp-2"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {s.mission}
                  </span>
                  <span
                    className="flex items-center gap-1 mt-2"
                    aria-label={`${s.tools.length} tools`}
                  >
                    {s.tools.slice(0, 8).map((id) => {
                      const t = toolsById.get(id);
                      return t ? (
                        <span
                          key={id}
                          title={t.name}
                          className="w-2 h-2 rounded-full"
                          style={{ background: getCategoryColor(t.category) }}
                        />
                      ) : null;
                    })}
                    <span className="text-[11px] ml-1" style={{ color: "var(--text-muted)" }}>
                      {s.tools.length} tools ·{" "}
                      {s.complexity ? (COMPLEXITY_LABEL[s.complexity] ?? s.complexity) : ""}
                      {s.monthly_cost ? ` · ${s.monthly_cost}` : ""}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
