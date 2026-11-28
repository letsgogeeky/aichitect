/**
 * D1 (SQLite) schema — the single source of truth for runtime data.
 *
 * The catalog itself (tools, stacks, slots, relationships) is NOT stored here:
 * data/*.json is the source of truth and ships in the bundle. The database
 * only holds what changes at runtime:
 *   - signals the crons compute per tool (tool_signals, snapshots, events,
 *     incidents, pricing/benchmark history)
 *   - user data (profiles, saved stacks, usage reports)
 *   - operational tables (status pages, AI response cache, MCP call log)
 *
 * Field names match column names (snake_case) so rows serialize straight
 * into the API shapes in lib/types.ts. Conventions: timestamps are ISO-8601 strings (TEXT) so they sort and compare
 * lexicographically and round-trip to the API unchanged; JSON columns use
 * Drizzle's `mode: "json"`; ids are app-generated UUIDs.
 *
 * After editing: `make db-generate name=<change>` to write a migration into
 * drizzle/, then `make db-migrate-local` / `make db-migrate`.
 */
import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { CostModel } from "@/lib/types";

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;
const uuid = () => crypto.randomUUID();

// ── Per-tool signals (overlaid onto data/tools.json at read time) ────────────

export const toolSignals = sqliteTable("tool_signals", {
  tool_id: text("tool_id").primaryKey(),
  github_stars: integer("github_stars"),
  stars_delta: integer("stars_delta"),
  health_score: integer("health_score"),
  is_stale: integer("is_stale", { mode: "boolean" }),
  /** GitHub reports the upstream repo as archived. */
  repo_archived: integer("repo_archived", { mode: "boolean" }),
  last_synced_at: text("last_synced_at"),
  pricing_hash: text("pricing_hash"),
  ttft_p50_ms: integer("ttft_p50_ms"),
  output_tokens_per_second: integer("output_tokens_per_second"),
  /** cost_model merged with live Artificial Analysis prices. */
  cost_model: text("cost_model", { mode: "json" }).$type<CostModel>(),
  benchmark_synced_at: text("benchmark_synced_at"),
  updated_at: text("updated_at").notNull().default(now),
});

export const toolSnapshots = sqliteTable(
  "tool_snapshots",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    tool_id: text("tool_id").notNull(),
    stars: integer("stars"),
    last_commit_at: text("last_commit_at"),
    open_issues: integer("open_issues"),
    forks: integer("forks"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    health_score: integer("health_score"),
    stars_delta: integer("stars_delta"),
    recorded_at: text("recorded_at").notNull().default(now),
  },
  (t) => [index("tool_snapshots_tool_recorded_idx").on(t.tool_id, t.recorded_at)]
);

export const toolEvents = sqliteTable(
  "tool_events",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    tool_id: text("tool_id").notNull(),
    type: text("type").notNull(),
    detected_at: text("detected_at").notNull().default(now),
    old_hash: text("old_hash"),
    new_hash: text("new_hash"),
    metadata: text("metadata", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (t) => [
    index("tool_events_detected_at_idx").on(t.detected_at),
    index("tool_events_tool_type_idx").on(t.tool_id, t.type, t.detected_at),
    index("tool_events_type_detected_idx").on(t.type, t.detected_at),
  ]
);

export const toolPricingHistory = sqliteTable(
  "tool_pricing_history",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    tool_id: text("tool_id").notNull(),
    recorded_at: text("recorded_at").notNull().default(now),
    pricing: text("pricing", { mode: "json" }).notNull(),
    cost_model: text("cost_model", { mode: "json" }),
    pricing_hash: text("pricing_hash").notNull(),
    diff: text("diff", { mode: "json" }),
  },
  (t) => [index("tool_pricing_history_tool_recorded_idx").on(t.tool_id, t.recorded_at)]
);

export const toolBenchmarkHistory = sqliteTable(
  "tool_benchmark_history",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    tool_id: text("tool_id").notNull(),
    recorded_at: text("recorded_at").notNull().default(now),
    ttft_p50_ms: integer("ttft_p50_ms"),
    output_tokens_per_second: integer("output_tokens_per_second"),
    ttfa_p50_ms: integer("ttfa_p50_ms"),
    input_cost_per_1k: real("input_cost_per_1k"),
    output_cost_per_1k: real("output_cost_per_1k"),
    model_slug: text("model_slug"),
    source: text("source").notNull().default("artificial_analysis"),
  },
  (t) => [index("tool_benchmark_history_tool_recorded_idx").on(t.tool_id, t.recorded_at)]
);

export const toolStatusPages = sqliteTable("tool_status_page", {
  tool_id: text("tool_id").primaryKey(),
  url: text("url").notNull(),
  kind: text("kind").notNull().default("atlassian_statuspage"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
});

export const toolIncidents = sqliteTable(
  "tool_incidents",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    tool_id: text("tool_id").notNull(),
    external_id: text("external_id").notNull(),
    started_at: text("started_at").notNull(),
    ended_at: text("ended_at"),
    severity: text("severity").notNull(),
    status: text("status").notNull(),
    title: text("title").notNull(),
    scope: text("scope", { mode: "json" }).$type<string[]>(),
    url: text("url").notNull(),
    last_synced_at: text("last_synced_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("tool_incidents_tool_external_uniq").on(t.tool_id, t.external_id),
    index("tool_incidents_tool_started_idx").on(t.tool_id, t.started_at),
  ]
);

// ── Users ────────────────────────────────────────────────────────────────────

export const profiles = sqliteTable("profiles", {
  id: text("id").primaryKey().$defaultFn(uuid),
  github_id: integer("github_id").notNull().unique(),
  github_username: text("github_username").notNull(),
  avatar_url: text("avatar_url"),
  created_at: text("created_at").notNull().default(now),
  updated_at: text("updated_at").notNull().default(now),
});

export const savedStacks = sqliteTable(
  "saved_stacks",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    user_id: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tool_ids: text("tool_ids", { mode: "json" }).$type<string[]>().notNull(),
    created_at: text("created_at").notNull().default(now),
    updated_at: text("updated_at").notNull().default(now),
  },
  (t) => [index("saved_stacks_user_idx").on(t.user_id)]
);

export const toolUsage = sqliteTable(
  "tool_usage",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    user_id: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    github_username: text("github_username").notNull(),
    avatar_url: text("avatar_url"),
    tool_id: text("tool_id").notNull(),
    used_at: text("used_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("tool_usage_user_tool_uniq").on(t.user_id, t.tool_id),
    index("tool_usage_tool_idx").on(t.tool_id),
  ]
);

export const productionUsage = sqliteTable(
  "production_usage",
  {
    id: text("id").primaryKey().$defaultFn(uuid),
    user_id: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    github_username: text("github_username").notNull(),
    avatar_url: text("avatar_url"),
    tools: text("tools", { mode: "json" }).$type<string[]>().notNull().default([]),
    stack_id: text("stack_id"),
    company_name: text("company_name"),
    project_url: text("project_url"),
    reported_at: text("reported_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("production_usage_user_stack_uniq")
      .on(t.user_id, t.stack_id)
      .where(sql`stack_id IS NOT NULL`),
  ]
);

// ── Operational ──────────────────────────────────────────────────────────────

export const aiResponseCache = sqliteTable(
  "ai_response_cache",
  {
    cache_key: text("cache_key").primaryKey(),
    response: text("response", { mode: "json" }).notNull(),
    created_at: text("created_at").notNull().default(now),
    expires_at: text("expires_at").notNull(),
  },
  (t) => [index("ai_response_cache_expires_idx").on(t.expires_at)]
);

export const mcpEvents = sqliteTable(
  "mcp_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tool: text("tool").notNull(),
    called_at: text("called_at").notNull().default(now),
    duration_ms: integer("duration_ms"),
    success: integer("success", { mode: "boolean" }).notNull(),
    tool_count: integer("tool_count"),
    skipped_count: integer("skipped_count"),
  },
  (t) => [
    index("mcp_events_called_at_idx").on(t.called_at),
    index("mcp_events_tool_idx").on(t.tool),
  ]
);
