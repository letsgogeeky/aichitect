import Link from "next/link";
import type { Tool } from "@/lib/types";
import { CATEGORIES, getCategoryColor } from "@/lib/types";
import SectionHeader from "./SectionHeader";

export default function CategoryIndex({ liveTools }: { liveTools: Tool[] }) {
  const counts = new Map<string, number>();
  for (const t of liveTools) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);

  return (
    <section className="max-w-[1100px] mx-auto px-4 sm:px-6 pb-16">
      <SectionHeader
        eyebrow="Browse"
        title="Every layer of the AI stack"
        action={{ label: "All categories", href: "/category" }}
      />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {CATEGORIES.filter((c) => counts.get(c.id)).map((c) => (
          <Link
            key={c.id}
            href={`/category/${c.id}`}
            className="flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 transition-colors hover:border-[var(--accent)]"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: getCategoryColor(c.id) }}
              />
              <span className="text-[13px] truncate" style={{ color: "var(--text-primary)" }}>
                {c.label}
              </span>
            </span>
            <span className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
              {counts.get(c.id)}
            </span>
          </Link>
        ))}
      </div>
      <p className="text-xs mt-4" style={{ color: "var(--text-muted)" }}>
        AIchitect maps the AI layer only. Deploy targets, CI, app databases and APM are your
        engineering org&apos;s call.
      </p>
    </section>
  );
}
