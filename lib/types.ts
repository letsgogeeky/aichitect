export interface Profile {
  id: string; // uuid — matches auth.users.id
  github_id: number;
  github_username: string;
  avatar_url: string | null;
  created_at: string;
}

export interface SavedStack {
  id: string;
  user_id: string;
  name: string;
  tool_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface ToolUsageSummary {
  count: number;
  avatars: { github_username: string; avatar_url: string | null }[];
  /** Whether the signed-in viewer marked this tool as used (false when signed out). */
  used: boolean;
}

export interface ProductionUsageSummary {
  count: number;
  /** Whether the signed-in viewer reported this stack/tool set as in production. */
  reported: boolean;
}

export interface FeedEvent {
  id: string;
  tool_id: string;
  tool_name: string;
  tool_category: CategoryId;
  type: ToolEventType;
  metadata: ToolEventMetadata;
  detected_at: string;
}

export interface FeedResponse {
  events: FeedEvent[];
  next_cursor: string | null;
}

export type ToolEventType =
  | "health_score_change"
  | "stale_transition"
  | "archived_detected"
  | "pricing_change"
  | "star_milestone"
  | "benchmark_drift"
  | "incident_started"
  | "incident_resolved";

export type ToolEventMetadata =
  | {
      old_score: number;
      new_score: number;
      delta: number;
      /** Populated on events written after AIC-146. Absent on older events. */
      stars_delta?: number | null;
      days_since_commit?: number | null;
      was_stale?: boolean;
      is_stale?: boolean;
    }
  | { archived: boolean; days_since_commit: number }
  | Record<string, never>
  | {
      old_pricing: Pricing | null;
      new_pricing: Pricing;
      old_cost_model: CostModel | null;
      new_cost_model: CostModel | null;
      /** Field-level diff with per-field delta_pct for numeric changes. Added with history tables. */
      diff?: Record<string, { old: unknown; new: unknown; delta_pct?: number }>;
    }
  | { milestone: number; stars: number }
  | {
      /** Both deltas are old → new percentage changes; negatives mean "got slower". */
      ttft_delta_pct: number | null;
      throughput_delta_pct: number | null;
      old_ttft_ms: number | null;
      new_ttft_ms: number | null;
      old_throughput: number | null;
      new_throughput: number | null;
      /** AA model slug at time of measurement — flips when the upstream model rolls over. */
      model_slug?: string | null;
    }
  | {
      /** Vendor's severity at incident start. 'major' | 'critical' for our threshold. */
      severity: "minor" | "major" | "critical";
      title: string;
      scope: string[];
      url: string;
      started_at: string;
      /** Present on incident_resolved only. */
      ended_at?: string;
      duration_minutes?: number;
    };

export interface ToolEvent {
  id: string;
  tool_id: string;
  type: ToolEventType;
  detected_at: string;
  old_hash: string | null;
  new_hash: string | null;
  metadata: ToolEventMetadata;
}

export type ToolType = "oss" | "commercial";

/**
 * Scope tag per the AIchitect rule (see SCOPE.md):
 *   ai-native — built around an LLM/ML model as the core abstraction.
 *   substrate — protocol/contract layer AI workflows depend on (specs, MCP SDKs).
 * There is no third category. General-purpose infrastructure (Vercel, Postgres) is out.
 */
export type ToolScope = "ai-native" | "substrate";

export type UseContext = "dev-productivity" | "app-infrastructure" | "both";

export type StackArchetype = "dev-productivity" | "app-infrastructure" | "hybrid";

export type RelationshipType = "integrates-with" | "commonly-paired-with" | "competes-with";

/**
 * Canonical lifecycle phases of an AI product, spanning both the development
 * workflow (how you build) and the runtime architecture (what runs in prod).
 * eval and observability deliberately span both tracks — same tools serve both.
 * See SCOPE.md for the rationale.
 */
export type LifecyclePhase =
  | "requirements"
  | "specs"
  | "design"
  | "coding"
  | "code-review"
  | "providers"
  | "orchestration"
  | "retrieval-memory"
  | "tools-mcp"
  | "guardrails"
  | "eval"
  | "observability";

export const LIFECYCLE_PHASES: readonly LifecyclePhase[] = [
  "requirements",
  "specs",
  "design",
  "coding",
  "code-review",
  "providers",
  "orchestration",
  "retrieval-memory",
  "tools-mcp",
  "guardrails",
  "eval",
  "observability",
] as const;

export type LifecycleTrack = "development" | "runtime" | "specialized";

export const LIFECYCLE_TRACKS: readonly LifecycleTrack[] = [
  "development",
  "runtime",
  "specialized",
] as const;

/** Phases belonging to each end-to-end track. eval + observability live in both. */
export const PHASES_BY_TRACK: Record<Exclude<LifecycleTrack, "specialized">, LifecyclePhase[]> = {
  development: [
    "requirements",
    "specs",
    "design",
    "coding",
    "code-review",
    "eval",
    "observability",
  ],
  runtime: [
    "providers",
    "orchestration",
    "retrieval-memory",
    "tools-mcp",
    "guardrails",
    "eval",
    "observability",
  ],
};

export type CategoryId =
  | "coding-assistants"
  | "autonomous-agents"
  | "agent-frameworks"
  | "pipelines-rag"
  | "llm-infra"
  | "design"
  | "devops"
  | "docs"
  | "product-mgmt"
  | "mcp"
  | "prompt-eval"
  | "specifications"
  | "spec-driven-dev"
  | "code-review-ai"
  | "fine-tuning"
  | "voice-ai"
  | "multimodal"
  | "browser-automation"
  | "observability"
  | "memory"
  | "guardrails";

export interface PricingPlan {
  name: string;
  price: string;
}

export interface Pricing {
  free_tier: boolean;
  plans: PricingPlan[];
}

export type CostModelType =
  | "per_token"
  | "per_seat"
  | "per_call"
  | "flat"
  | "usage_based"
  | "free"
  | "per_event"
  | "per_vector_query";

/**
 * Structured cost formula for the AI Stack Simulator (AIC-124).
 * Separate from `Pricing` by design — `Pricing` is a display/marketing model
 * (tier names, price strings for UI); `CostModel` is a computation model
 * (numeric rates the simulator uses to project cost at scale).
 * Populated for ~128 tools. OSS/self-hosted tools and those with opaque
 * enterprise pricing omit it — see CLAUDE.md for coverage rules.
 */
export interface CostModel {
  /** Required — tells the simulator how to compute cost */
  type: CostModelType;
  /** USD per 1k input tokens — LLM providers only */
  input_cost_per_1k_tokens?: number;
  /** USD per 1k output tokens — LLM providers only */
  output_cost_per_1k_tokens?: number;
  /** USD per 1k tokens for prompt-cache reads (typically ~10% of standard input). */
  cached_input_cost_per_1k_tokens?: number;
  /** USD per 1k tokens for prompt-cache writes (Anthropic charges ~125% of standard input). */
  cache_write_cost_per_1k_tokens?: number;
  /** USD per 1k input tokens via batch API (typically 50% of standard). */
  batch_input_cost_per_1k_tokens?: number;
  /** USD per 1k output tokens via batch API (typically 50% of standard). */
  batch_output_cost_per_1k_tokens?: number;
  /** USD flat monthly base */
  cost_per_month_base?: number;
  /** USD per seat/month */
  cost_per_seat?: number;
  /** USD per call/request — used when type is per_call and a published rate exists. */
  cost_per_call?: number;
  /** USD per logged event — eval/observability tools (Langfuse, Braintrust). */
  cost_per_event?: number;
  /** USD per GB-month of vector storage — vector DB pricing model. */
  storage_cost_per_gb_month?: number;
  /** USD per million read units / queries — vector DB pricing model. */
  query_cost_per_million?: number;
  /** USD per million write units — vector DB pricing model. */
  write_cost_per_million?: number;
  /** Minimum monthly spend regardless of usage (e.g. Pinecone Standard $50). */
  min_monthly_cost?: number;
  /** Human-readable free tier limit, e.g. "10k vectors", "1M tokens/mo" */
  free_tier_limit?: string;
  /** Canonical pricing page URL */
  pricing_url?: string;
}

/**
 * Multi-strategy detection signals for the Stack Genome parser.
 * Each array contains strings matched against a specific input source.
 * Tools with all empty arrays are "manual-only" — shown in the "Did we miss anything?" UI.
 */
export interface ToolAliases {
  npm: string[]; // npm/yarn package names (package.json dependencies)
  pip: string[]; // PyPI package names (requirements.txt / pyproject.toml)
  env_vars: string[]; // env var key names (.env.example, docker-compose.yml)
  config_files: string[]; // file path prefixes/patterns (file tree detection)
}

export interface Tool {
  id: string;
  name: string;
  category: CategoryId;
  tagline: string;
  description: string;
  type: ToolType;
  pricing: Pricing;
  github_stars: number | null;
  slot: string;
  prominent?: boolean;
  provider?: string; // e.g. "anthropic" | "openai" | "mistral" | "cohere" — only set for provider-tied tools
  choose_if?: string[]; // ≤3 decision signals shown in comparison panel
  aliases?: ToolAliases; // Stack Genome detection signals
  website_url: string | null;
  github_url: string | null;
  /** Which paradigm this tool belongs to — used by the Genome for archetype detection */
  use_context: UseContext;
  // Health fields populated by nightly GitHub sync (AIC-9)
  health_score?: number | null; // 0–100 composite score
  last_synced_at?: string | null; // ISO timestamp of last GitHub sync
  is_stale?: boolean | null; // true if no commits in 90d or repo is archived
  stars_delta?: number | null; // 30d star velocity; null until a 30d-prior snapshot exists (AIC-97)
  /** ISO date when this tool was first added to the directory — drives "New" badge */
  added_at?: string | null;
  /** Simulator cost model — see CostModel. Absent for OSS/self-hosted and opaque-enterprise tools. */
  cost_model?: CostModel;
  /**
   * p50 end-to-end latency in ms for non-LLM tools (vector DBs, frameworks,
   * eval, guardrails). For LLM providers, use `ttft_p50_ms` + `output_tokens_per_second`
   * to compute token-aware latency.
   */
  latency_p50_ms?: number | null;
  /** p50 time-to-first-token in ms — LLM providers only. Synced from Artificial Analysis. */
  ttft_p50_ms?: number | null;
  /** p50 generation throughput in output tokens/sec — LLM providers only. Synced from AA. */
  output_tokens_per_second?: number | null;
  /** Provider rate limit at standard tier — tokens per minute. */
  max_tpm?: number | null;
  /** Provider rate limit at standard tier — requests per minute. */
  max_rpm?: number | null;
  /** For vector DBs: typical bytes per stored vector (used to project storage cost from vector count). */
  bytes_per_vector?: number | null;

  // ── AIC scope/lifecycle (PR 1) ─────────────────────────────────────────────
  /** Per SCOPE.md. `ai-native` is the default; `substrate` for specs/MCP SDKs. */
  scope: ToolScope;
  /**
   * Which lifecycle phases this tool can fit into. A tool can span multiple
   * (e.g. langfuse → ["eval", "observability"]). Empty array is allowed during
   * the backfill window (PR 1) but must be populated by PR 2.
   */
  lifecycle_phases: LifecyclePhase[];
  /**
   * True when the upstream repo has been archived on GitHub. Hidden from
   * /explore default view; detail page at /tool/<id> remains accessible.
   * Pulse cron fires the `archived_detected` event when this flips true.
   */
  archived?: boolean;
}

export interface Relationship {
  source: string;
  target: string;
  type: RelationshipType;
  /** How the two tools are used together (enriched relationships only) */
  how?: string;
  /** What outcome the pairing achieves (enriched relationships only) */
  achieves?: string;
  /** Archetype context — if set, this edge only applies within that archetype ("hybrid" | "dev-productivity" | "app-infrastructure") */
  context?: string;
}

export interface StackFlowEdge {
  from: string;
  to: string;
  label: string;
}

export type StackCluster = "build" | "automate" | "ship" | "comply" | "understand";

/** 1 = solo, 2-5 = small, 6-20 = team, 20+ = org */
export type TeamSize = "solo" | "small" | "team" | "org";

/** free = $0, low = <$500/mo, mid = $500–$5k, high = unlimited/enterprise */
export type BudgetTier = "free" | "low" | "mid" | "high";

export type UseCase =
  | "rag"
  | "chatbot"
  | "coding-assistant"
  | "automation"
  | "observability"
  | "compliance";

export type Stage = "prototype" | "mvp" | "production" | "scale";

export interface StackRejection {
  tool: string; // tool id
  reason: string;
}

export interface Stack {
  id: string;
  name: string;
  description: string;
  target: string;
  tools: string[];
  flow: StackFlowEdge[];
  cluster: StackCluster;
  mission: string;
  not_in_stack: StackRejection[];
  kill_conditions: string[];
  graduates_to?: string;
  archetype: StackArchetype;
  tags?: string[];
  why?: string;
  tradeoffs?: string;
  complexity?: "beginner" | "intermediate" | "advanced";
  monthly_cost?: string;
  /** Team sizes this stack is designed for */
  target_team_size?: TeamSize[];
  /** Budget tier this stack fits */
  budget_tier?: BudgetTier;
  /** Primary use cases this stack addresses */
  use_cases?: UseCase[];
  /** Project stages where this stack applies */
  stage?: Stage[];

  // ── AIC lifecycle (PR 1) ────────────────────────────────────────────────────
  /**
   * Which end-to-end track this stack belongs to.
   * `development` = how you build (PRD → coded → shipped).
   * `runtime`     = what the AI product is (providers → orchestration → obs).
   * `specialized` = narrow slice (default during the PR 1 backfill).
   */
  track: LifecycleTrack;
  /**
   * Phases this stack claims to cover. Empty array allowed during the PR 1
   * backfill; PR 3 fills these from the per-tool lifecycle_phases.
   */
  phases: LifecyclePhase[];
}

export const STACK_CLUSTERS: { id: StackCluster; label: string; tagline: string }[] = [
  { id: "build", label: "Build", tagline: "Ship this week" },
  { id: "automate", label: "Automate", tagline: "AI does the work" },
  { id: "ship", label: "Ship & Harden", tagline: "Make it trustworthy" },
  { id: "comply", label: "Comply & Restrict", tagline: "Nothing leaves the building" },
  { id: "understand", label: "Understand", tagline: "Data is the product" },
];

export type SlotPriority = "required" | "recommended" | "optional" | "not-applicable";

export interface Slot {
  id: string;
  name: string;
  description: string;
  tools: string[];
  /** Per-archetype priority — use the detected stack archetype to look up the right value */
  priority: Record<StackArchetype, SlotPriority>;
  suggest?: string; // tool id to recommend when slot is empty
  suggest_reason?: string; // one-line reason shown in health panel
}

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
}

// Stack layer groups — used for pipeline reasoning UI
export interface StackLayer {
  id: string;
  label: string; // short display name: "Development", "AI Logic", etc.
  question: string; // "What question does this answer in your stack?"
  description: string;
  categories: CategoryId[];
}

export const STACK_LAYERS: StackLayer[] = [
  {
    id: "planning",
    label: "Planning & Spec",
    question: "What are you building and how is it defined?",
    description:
      "Specification engineering, API design, and architecture — the upstream layer where what gets built is defined.",
    categories: ["specifications", "product-mgmt"],
  },
  {
    id: "development",
    label: "Development",
    question: "How do you write and ship code?",
    description: "Your daily coding environment and the agents that handle tasks for you.",
    categories: ["coding-assistants", "autonomous-agents"],
  },
  {
    id: "ai-logic",
    label: "AI Logic",
    question: "How does your AI think and act?",
    description:
      "Frameworks and pipelines that structure how your AI reasons, plans, and retrieves knowledge.",
    categories: ["agent-frameworks", "pipelines-rag"],
  },
  {
    id: "models-infra",
    label: "Models & Infra",
    question: "Which models and infrastructure power it?",
    description:
      "LLM providers, model routing, vector databases, compute infrastructure, fine-tuning, and multimodal models.",
    categories: ["llm-infra", "fine-tuning", "multimodal"],
  },
  {
    id: "tooling",
    label: "Tooling",
    question: "How do you build, observe, and extend it?",
    description:
      "DevOps automation, observability, MCP servers, evals, docs, design tooling, voice AI, and browser automation.",
    categories: [
      "devops",
      "prompt-eval",
      "observability",
      "memory",
      "guardrails",
      "mcp",
      "design",
      "docs",
      "voice-ai",
      "browser-automation",
    ],
  },
];

export const CATEGORIES: CategoryMeta[] = [
  // Matches --accent in globals.css (deliberately, coding-assistants is the
  // flagship category) — brightened alongside it for the same reason: failed
  // as text on tinted badge backgrounds (4.41-4.48:1, axe-core confirmed).
  { id: "coding-assistants", label: "Coding Assistants", color: "#8e80ff" },
  { id: "autonomous-agents", label: "Autonomous Agents", color: "#ff6b6b" },
  { id: "agent-frameworks", label: "Agent Frameworks", color: "#fdcb6e" },
  { id: "pipelines-rag", label: "Pipelines & RAG", color: "#26de81" },
  { id: "llm-infra", label: "LLM Infrastructure", color: "#4ecdc4" },
  { id: "design", label: "Design & UI", color: "#ff9f43" },
  { id: "devops", label: "AI-Augmented Code Quality", color: "#fd9644" },
  { id: "docs", label: "Documentation", color: "#74b9ff" },
  { id: "product-mgmt", label: "Product & PM", color: "#fd79a8" },
  { id: "mcp", label: "MCP Servers", color: "#a29bfe" },
  { id: "prompt-eval", label: "Prompt & Eval", color: "#55efc4" },
  { id: "specifications", label: "Specifications", color: "#e17055" },
  // #d63031 (original) was 4.07:1 as text on --bg, failing AA — the only
  // category color that failed at full opacity. Lightened further after the
  // first pass (#dc4c4d) still fell short (4.38:1) against a tinted badge bg.
  { id: "spec-driven-dev", label: "Spec-Driven Dev", color: "#df5d5e" },
  { id: "code-review-ai", label: "AI Code Review", color: "#0984e3" },
  { id: "fine-tuning", label: "Fine-tuning", color: "#e84393" },
  { id: "voice-ai", label: "Voice AI", color: "#00b894" },
  // #6c5ce7 (3.95:1 vs --surface) failed AA when used as raw text on the
  // /category listing cards — same "category color used directly as text"
  // pattern as spec-driven-dev above. +5% lightness, same hue/saturation —
  // needed more headroom than a plain --surface check suggested, since the
  // same color is also used as text on its own translucent tinted badge
  // background (`color + "14"`), which is *lighter* than --surface and so
  // narrows the contrast margin rather than widening it.
  { id: "multimodal", label: "Multimodal", color: "#8072ea" },
  { id: "browser-automation", label: "Browser Automation", color: "#f0932b" },
  { id: "observability", label: "Observability", color: "#45aaf2" },
  { id: "memory", label: "Memory & Persistence", color: "#e056fd" },
  { id: "guardrails", label: "AI Guardrails", color: "#22a6b3" },
];

export function getCategoryColor(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)?.color ?? "#8282a6";
}

/**
 * Picks dark or light text for a solid background color, using WCAG relative
 * luminance so the choice actually passes contrast — not just "light bg gets
 * dark text" by eyeballing it. Category colors span from near-black-passing
 * to near-white-passing, so a fixed direction is wrong for some of them.
 */
export function getReadableTextColor(bgHex: string): string {
  const hex = bgHex.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  // Relative luminance of var(--bg) (#0a0a0f) and pure white — white, not the
  // app's dimmer off-white text-primary, because some mid-luminance category
  // colors only clear 4.5:1 against true white, not against #f0f0f8.
  const darkLum = 0.00316;
  const lightLum = 1;
  const contrastWithDark =
    (Math.max(luminance, darkLum) + 0.05) / (Math.min(luminance, darkLum) + 0.05);
  const contrastWithLight =
    (Math.max(luminance, lightLum) + 0.05) / (Math.min(luminance, lightLum) + 0.05);
  return contrastWithDark >= contrastWithLight ? "var(--bg)" : "#ffffff";
}
