import Link from "next/link";
import type { ReactNode } from "react";
import type { Tool } from "@/lib/types";
import {
  IconCompare,
  IconGenome,
  IconLayers,
  IconNetwork,
  IconSettings2,
  IconSimulator,
} from "@/components/icons";
import SectionHeader from "./SectionHeader";

interface Props {
  stackCount: number;
  liveToolCount: number;
  comparisons: [Tool, Tool][];
}

interface Intent {
  title: string;
  body: string;
  href: string;
  cta: string;
  accent: string;
  Icon: (props: { size?: number }) => ReactNode;
  extra?: ReactNode;
}

export default function IntentGrid({ stackCount, liveToolCount, comparisons }: Props) {
  const intents: Intent[] = [
    {
      title: "I'm starting from zero",
      body: "Answer a few questions about your team, budget and use case, and get the curated stack that fits — with what to skip and when to outgrow it.",
      href: "/match",
      cta: "Match me to a stack",
      accent: "#00d4aa",
      Icon: IconLayers,
      extra: (
        <Link
          href="/stacks"
          className="text-xs hover:underline"
          style={{ color: "var(--text-muted)" }}
        >
          or browse all {stackCount} stacks
        </Link>
      ),
    },
    {
      title: "I already have a stack",
      body: "Paste a package.json or requirements.txt. Genome detects your AI tools, scores slot coverage and challenges every choice.",
      href: "/genome",
      cta: "Audit my stack",
      accent: "#26de81",
      Icon: IconGenome,
    },
    {
      title: "I'm choosing between tools",
      body: "Pricing, licence, stars, shared integrations and when to pick which — side by side.",
      href: "/compare",
      cta: "Compare any two",
      accent: "#fd9644",
      Icon: IconCompare,
      extra: comparisons.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {comparisons.map(([a, b]) => (
            <Link
              key={`${a.id}-${b.id}`}
              href={`/compare/${a.id}/${b.id}`}
              className="text-xs px-2 py-0.5 rounded-md hover:underline"
              style={{ background: "var(--btn)", color: "var(--text-secondary)" }}
            >
              {a.name} vs {b.name}
            </Link>
          ))}
        </div>
      ),
    },
    {
      title: "I know the slots I need",
      body: "Pick one tool per slot and watch the stack wire itself together. Health checks flag gaps; the result is a shareable URL.",
      href: "/builder",
      cta: "Open the Builder",
      accent: "#ff6b6b",
      Icon: IconSettings2,
    },
    {
      title: "I need to know what it'll cost",
      body: "Project per-token spend with caching and batch discounts, token-aware latency, and where your stack breaks at scale.",
      href: "/simulate",
      cta: "Run a simulation",
      accent: "#a29bfe",
      Icon: IconSimulator,
    },
    {
      title: "Show me the whole landscape",
      body: `All ${liveToolCount} live tools as a graph — filter by category, follow integrations and rivalries, switch between 2D and 3D.`,
      href: "/explore",
      cta: "Explore the graph",
      accent: "#8e80ff",
      Icon: IconNetwork,
    },
  ];

  return (
    <section className="max-w-[1100px] mx-auto px-4 sm:px-6 pb-16">
      <SectionHeader eyebrow="Start here" title="What are you trying to do?" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {intents.map(({ title, body, href, cta, accent, Icon, extra }) => (
          <div
            key={href}
            className="flex flex-col gap-3 rounded-xl p-5"
            style={{
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              borderTop: `2px solid ${accent}`,
            }}
          >
            <div className="flex items-center gap-2" style={{ color: accent }}>
              <Icon />
              <h3 className="text-base font-semibold m-0" style={{ color: "var(--text-primary)" }}>
                {title}
              </h3>
            </div>
            <p className="text-sm leading-relaxed m-0" style={{ color: "var(--text-secondary)" }}>
              {body}
            </p>
            {extra}
            <Link
              href={href}
              className="mt-auto inline-flex items-center justify-center h-10 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90"
              style={{ background: `${accent}1f`, border: `1px solid ${accent}55`, color: accent }}
            >
              {cta} →
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
