"use client";

import { useState, useEffect } from "react";
import { useUser } from "@/hooks/useUser";
import type { ProductionUsageSummary } from "@/lib/types";

interface Props {
  stackId?: string;
  tools?: string[];
}

export function ProductionUsageSection({ stackId, tools }: Props) {
  const { user, signIn } = useUser();
  const [count, setCount] = useState(0);
  const [reported, setReported] = useState(false);
  const [loading, setLoading] = useState(false);

  const query = stackId
    ? `stack_id=${encodeURIComponent(stackId)}`
    : tools?.length
      ? `tools=${encodeURIComponent(tools.join(","))}`
      : null;

  function apply(summary: ProductionUsageSummary) {
    setCount(summary.count);
    setReported(summary.reported);
  }

  // Re-fetch when the viewer changes so `reported` reflects who is signed in.
  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    fetch(`/api/production-usage?${query}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((summary: ProductionUsageSummary | null) => {
        if (!cancelled && summary) apply(summary);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [query, user?.id]);

  async function toggle() {
    if (!user) {
      signIn();
      return;
    }
    if (!query) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/production-usage?${query}`, {
        method: reported ? "DELETE" : "POST",
      });
      if (r.ok) apply(await r.json());
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        padding: "0 12px",
        height: 32,
        borderRadius: 7,
        fontSize: 12,
        fontWeight: 600,
        cursor: loading ? "default" : "pointer",
        opacity: loading ? 0.6 : 1,
        background: reported ? "#26de8118" : "var(--btn)",
        border: `1px solid ${reported ? "#26de8144" : "var(--btn-border)"}`,
        color: reported ? "#26de81" : "var(--text-secondary)",
        transition: "all 150ms",
        flexShrink: 0,
        textDecoration: "none",
      }}
    >
      {reported ? "✓ Running in prod" : "I run this in prod"}
      {count > 0 && (
        <span
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: reported ? "var(--success)" : "var(--text-muted)",
          }}
        >
          · {count}
        </span>
      )}
    </button>
  );
}
