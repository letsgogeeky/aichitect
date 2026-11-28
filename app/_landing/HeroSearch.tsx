"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { searchEntries, type SearchEntry } from "@/lib/landing";

interface Props {
  entries: SearchEntry[];
  /** group id (category or cluster) → dot color */
  groupColors: Record<string, string>;
  /** Shown as one-click suggestions under the input. */
  suggestions: { label: string; href: string }[];
}

function hrefFor(entry: SearchEntry): string {
  return entry.kind === "tool" ? `/tool/${entry.id}` : `/stacks/${entry.id}`;
}

export default function HeroSearch({ entries, groupColors, suggestions }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);

  const results = useMemo(() => searchEntries(entries, query), [entries, query]);

  // "/" focuses the search from anywhere on the page, like most dev tools.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (e.key !== "/" || target.closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(entry: SearchEntry) {
    setOpen(false);
    router.push(hrefFor(entry));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      go(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  }

  const showList = open && query.trim().length > 0;

  return (
    <div className="w-full max-w-[620px] mx-auto">
      <div className="relative">
        <svg
          aria-hidden
          className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--text-muted)"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.5" y2="16.5" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
          aria-label="Search tools and stacks"
          placeholder="Search a tool, a need, or a stack — e.g. “vector db”, “Cursor”, “voice”"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className="w-full h-14 rounded-xl pl-12 pr-14 text-[15px] outline-none transition-colors focus:border-[var(--accent)]"
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--border-2)",
            color: "var(--text-primary)",
          }}
        />
        <kbd
          aria-hidden
          className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 items-center justify-center w-6 h-6 rounded text-[12px]"
          style={{ border: "1px solid var(--border-2)", color: "var(--text-muted)" }}
        >
          /
        </kbd>

        {showList && (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-30 left-0 right-0 mt-2 rounded-xl overflow-hidden text-left shadow-2xl"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border-2)" }}
          >
            {results.length === 0 ? (
              <li className="px-4 py-3 text-sm" style={{ color: "var(--text-muted)" }}>
                No match. Try a category like “observability” or{" "}
                <Link href="/explore" className="underline">
                  browse the graph
                </Link>
                .
              </li>
            ) : (
              results.map((r, i) => (
                <li
                  key={`${r.kind}-${r.id}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    go(r);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className="flex items-center gap-3 px-4 py-2.5 cursor-pointer"
                  style={{ background: i === active ? "var(--btn)" : "transparent" }}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: groupColors[r.group] ?? "var(--text-muted)" }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span
                        className="text-sm font-semibold truncate"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {r.name}
                      </span>
                      {r.kind === "stack" && <Tag color="var(--accent-2)">Stack</Tag>}
                      {r.archived && <Tag color="var(--danger)">Retired</Tag>}
                    </span>
                    <span className="block text-xs truncate" style={{ color: "var(--text-muted)" }}>
                      {r.hint}
                    </span>
                  </span>
                  <span aria-hidden className="text-xs" style={{ color: "var(--text-muted)" }}>
                    ↵
                  </span>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
        <span className="text-xs" style={{ color: "var(--text-muted)" }}>
          Popular:
        </span>
        {suggestions.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="text-xs px-2.5 py-1 rounded-md transition-colors hover:text-[var(--text-primary)]"
            style={{
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            {s.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Tag({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span
      className="text-[11px] font-semibold px-1.5 rounded shrink-0"
      style={{ color, border: `1px solid ${color}`, opacity: 0.9 }}
    >
      {children}
    </span>
  );
}
