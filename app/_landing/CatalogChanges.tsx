import Link from "next/link";
import type { Tool } from "@/lib/types";
import { getCategoryColor } from "@/lib/types";
import SectionHeader from "./SectionHeader";

interface Props {
  added: { date: string | null; tools: Tool[] };
  retired: Tool[];
}

function formatMonth(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** First sentence of a description — retired tools lead with what happened. */
function firstSentence(text: string): string {
  const end = text.search(/[.:](\s|$)/);
  return end === -1 ? text : text.slice(0, end);
}

export default function CatalogChanges({ added, retired }: Props) {
  return (
    <section className="max-w-[1100px] mx-auto px-4 sm:px-6 pb-16">
      <SectionHeader
        eyebrow="Kept current"
        title="What changed in the catalog"
        action={{ label: "Live activity feed", href: "/feed" }}
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {added.date && (
          <div
            className="rounded-xl p-5"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
          >
            <h3 className="text-sm font-semibold mb-3" style={{ color: "var(--success)" }}>
              New in {formatMonth(added.date)} · {added.tools.length} tools
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 m-0 p-0 list-none">
              {added.tools.map((t) => (
                <li key={t.id} className="min-w-0">
                  <Link href={`/tool/${t.id}`} className="group flex items-start gap-2">
                    <span
                      className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                      style={{ background: getCategoryColor(t.category) }}
                    />
                    <span className="min-w-0">
                      <span
                        className="block text-[13px] font-medium group-hover:underline"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t.name}
                      </span>
                      <span
                        className="block text-xs truncate"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t.tagline}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div
          className="rounded-xl p-5"
          style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
        >
          <h3 className="text-sm font-semibold mb-1" style={{ color: "var(--danger)" }}>
            Retired, sunset or absorbed · {retired.length} tools
          </h3>
          <p className="text-xs mb-3" style={{ color: "var(--text-muted)" }}>
            Hidden from the graph and pulled from stacks. Each page says what happened and what to
            use instead.
          </p>
          <ul className="flex flex-wrap gap-1.5 m-0 p-0 list-none">
            {retired.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/tool/${t.id}`}
                  title={firstSentence(t.description)}
                  className="inline-block text-xs px-2 py-1 rounded-md line-through decoration-1 hover:no-underline hover:text-[var(--text-primary)]"
                  style={{
                    background: "var(--btn)",
                    border: "1px solid var(--border)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {t.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
