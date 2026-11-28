@AGENTS.md

# AIchitect — Project Context

**Brand:** "Cut the noise. Pick your AI stack."
**Domain:** aichitect.dev | **Stack:** Next.js 16 + React Flow + Three.js + Tailwind v4 + TypeScript
**Scope rule:** [`SCOPE.md`](./SCOPE.md) — the single source of truth for what belongs in the catalog. Read it before adding a tool.

## Deployment

**Live on Cloudflare Workers** (`aichitect-web`) via OpenNext as of 2026-10-02 — tracked in Linear [AIC-182], same playbook proven on Thoth (2026-09-23) and Sopdet (2026-09-29). `aichitect.dev`, `www.aichitect.dev`, and `aichitect-staging.aichitect.dev` all serve the Worker. Vercel's deployment was already down (`402 DEPLOYMENT_DISABLED`) by the time of the cutover, so this fixed an outage rather than disrupting live traffic.

- **Deploy**: `make deploy` → `scripts/deploy.sh`, run on the **host**, not Docker (OpenNext bakes absolute build paths into the bundle; workerd needs the host's native build). Manual by choice, like Thoth and Sopdet. `next build` inlines the `NEXT_PUBLIC_POSTGRES_SUPABASE_*` values from `.env.local`; runtime secrets are Worker secrets (`wrangler secret put`).
- **Analytics**: `@vercel/analytics` / `speed-insights` removed (they only report through Vercel). PostHog stays; Cloudflare Web Analytics is enabled per hostname in the Cloudflare dashboard (automatic setup, no code).
- **Database**: staying on **Supabase** entirely — verified empirically that its REST API (PostgREST) works fine from workerd, unlike Thoth/Sopdet which hit a raw-Postgres-TCP incompatibility and had to move to PlanetScale. This app never makes a direct Postgres connection at runtime, so that problem doesn't apply here. No database migration happened or is needed.
- **Crons**: `worker.ts` provides a custom `scheduled()` handler (via a self-referencing `SELF` service binding) dispatching to the same `/api/cron/*` routes Vercel Cron used to hit — `@opennextjs/cloudflare` exports no `scheduled()` of its own, so `wrangler.jsonc`'s `triggers.crons` would otherwise silently no-op. All 3 crons (sync-health, sync-benchmarks, sync-incidents) verified firing correctly post-cutover.
- **`export const runtime = "edge"` was removed from every OG/badge route** — OpenNext-Cloudflare runs everything in a single Workers runtime; the Vercel edge/node split doesn't apply the same way. See "Edge runtime & SSR rules" below, which is being revised accordingly.
- **`GITHUB_TOKEN` deliberately deferred** (Ramy's call, 2026-10-02) — not set as a Worker secret. `sync-health` runs unauthenticated (60 req/hr) and effectively processes nothing until this is set. Needs a GitHub PAT with read-only/public-repo scope.
- **Two pre-existing bugs found in `sync-incidents`, unrelated to this migration** (would fail identically on Vercel): some Cohere incidents have a null `shortlink`, which violates `tool_incidents.url`'s NOT NULL constraint; Replicate's configured status-page URL now returns HTML instead of JSON (stale URL, needs updating in whatever table configures `status_pages`).
- GitHub OAuth continues working unchanged post-cutover — Supabase's Redirect URLs allowlist is keyed to the domain (`aichitect.dev`), not the hosting platform, so the existing entry from the Vercel era still applies. The staging subdomain is a separate, lower-priority gap (OAuth doesn't work there — `https://aichitect-staging.aichitect.dev/**` was never added to Supabase's allowlist — a dashboard change, not code).
- `terraform/` — own directory and state, not shared with Thoth's or Sopdet's.

## Engineering philosophy

This is a greenfield project. Always build clean:

- **No adapter layers** — if the DB schema or TypeScript type is designed a certain way, the rest of the code conforms to it. Never write a mapping/transform function to bridge an old shape to a new one just to avoid touching other files.
- **No backwards-compat shims** — if a type changes, update all call sites. If a field is renamed, rename it everywhere. The cost of a clean sweep is low at this stage.
- **No workarounds** — if something is wrong, fix the root cause. Don't patch around it with defensive code, re-exports, or fallback casts that exist only to preserve a broken old shape.

The exception: once we have production data that can't be migrated cheaply, or a public API contract we can't break, we'll revisit. Until then, always reach for the clean solution.

## Dev workflow

- **Docker only** — never run `npm` or `node` locally. All dev runs through docker-compose.
- Hot reload via volume mounts. Rebuild image only when adding new packages to `package.json`.

### Make targets

| Command                  | When to use                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| `make run`               | Start dev server (applies local migrations + seeds, then tails logs)                      |
| `make down`              | Stop and remove containers                                                                |
| `make rebuild`           | After adding packages to `package.json` — full reinstall + rebuild                        |
| `make restart`           | Restart containers without rebuilding                                                     |
| `make shell`             | Open a shell inside the running container                                                 |
| `make logs`              | Tail logs without restarting                                                              |
| `make typecheck`         | Run `tsc --noEmit` inside the container                                                   |
| `make lint`              | Run ESLint                                                                                |
| `make format`            | Run Prettier                                                                              |
| `make test`              | Run Vitest test suite                                                                     |
| `make check`             | Run lint + typecheck + test in one shot                                                   |
| `make sync-counts`       | After modifying data files — syncs tool/stack/relationship counts in README and CLAUDE.md |
| `make seed-validate`     | Validate JSON data integrity without a DB connection                                      |
| `make db-push-local`     | Apply pending migrations to local Postgres                                                |
| `make db-push`           | Promote verified migrations to remote Supabase                                            |
| `make db-migrate name=X` | Scaffold a new migration file                                                             |
| `make db-reset-local`    | Wipe and re-apply all migrations locally (destructive)                                    |

## Git & PR workflow

**Branching:**

- Always branch from the current active branch: `git checkout -b feat/AIC-N`
- Ramy ensures the active branch is the correct base before starting — no merging or rebasing needed.

**Commits (Ramy signs — never run `git commit`):**

1. Stage specific files: `git add <files>`
2. Print the commit message for Ramy to copy and run himself
3. Ramy runs `git commit` — his signing config applies automatically
4. After Ramy confirms the commit, open the PR with `gh pr create`

**Pre-PR gate — always run `make check` before opening a PR.** It runs lint + typecheck + tests in one shot. Do not open a PR if `make check` fails.

**PR format (concise):**

- Title: `feat(scope): AIC-N — short description` (≤60 chars)
- Body: 3–5 bullet summary of what changed and why, plus a short test plan checklist
- No walls of text, no restating every file changed

## Architecture

```
app/
  page.tsx                          → landing page: search-first hero, intent grid, stacks by cluster, catalog changes, categories (static JSON only)
  _landing/                         → landing sections (HeroSearch is the only client component); data selection lives in lib/landing.ts
  layout.tsx                        → root metadata (OG, JSON-LD, robots, favicon)
  opengraph-image.tsx               → root OG image (1200×630)
  error.tsx                         → root error boundary
  robots.ts                         → /robots.txt
  sitemap.ts                        → /sitemap.xml
  explore/                          → full tool graph (FilterPanel + ExploreGraph + DetailPanel)
    og/route.tsx                    → OG image for /explore
  stacks/
    StacksClient.tsx                → layout shell: wires state + delegates to sub-components
    components/
      StackSidebar.tsx              → cluster tabs + stack list aside
      StackDetailHeader.tsx         → detail header; owns killOpen state internally
      MobileStackPicker.tsx         → full-screen mobile stack overlay
    og/route.tsx                    → OG image for /stacks
    opengraph-image.tsx             → stacks OG image generator
  builder/
    BuilderClient.tsx               → wires useBuilderState + renders BuilderSlotList / BuilderGraph / MobileSlotPicker
    components/
      BuilderSlotList.tsx           → desktop aside: slot accordion + compare buttons + StackHealthPanel
      MobileSlotPicker.tsx          → BottomSheet wrapper for mobile slot picking
    og/route.tsx                    → OG image for /builder
    opengraph-image.tsx             → builder OG image (reads ?s= param)
  compare/
    CompareClient.tsx               → wires tool pair + relationships, renders ComparisonPanel
    [toolA]/[toolB]/page.tsx        → side-by-side comparison view
    og/                             → (route exists but no OG image defined yet)
  genome/
    GenomeClient.tsx                → state machine (step, detectedIds, workflowIds, URL sync) + context provider + Suspense
    GenomeContext.tsx               → GenomeData interface, GenomeDataCtx, useGenomeData hook
    error.tsx                       → genome-specific error boundary
    components/
      ScanStep.tsx                  → dependency file input tabs + detect step
      WorkflowStep.tsx              → workflow group selection step
      ResultsView.tsx               → composes FitnessGauge + Stat + SlotGrid + MissingPanel
      FitnessGauge.tsx              → SVG arc gauge for genome tier
      Stat.tsx                      → single stat display (label + value)
      SlotGrid.tsx                  → grid of recommended tools per slot
      MissingPanel.tsx              → list of unfilled slots grouped by priority
      ProgressDots.tsx              → step progress indicator dots
      ChallengePanel.tsx            → genome challenge/quiz panel
      GraduationBanner.tsx          → banner shown when genome score is high
      RoastPanel.tsx                → AI-powered stack roast panel
    og/route.tsx                    → OG image for /genome
  match/                            → stack quiz / match flow
  profile/[username]/               → public user profile page
  changelog/                        → product changelog
  api/
    roast/route.ts                  → GET — AI stack roast (Google AI)
    challenge/route.ts              → POST — genome challenge submission
    cron/sync-health/route.ts       → GET — nightly GitHub health sync (cron, requires CRON_SECRET)
  badge/
    route.ts                        → GET /badge?s=cursor,langgraph → shields.io-style SVG
    tool/[toolId]/route.ts          → GET /badge/tool/:id → per-tool badge
  auth/
    callback/route.ts               → GitHub OAuth callback handler (Supabase Auth)
hooks/
  useComparisonMode.ts  → selectedTool, compareMode, comparisonTools, URL sync for ExploreGraph
  useBuilderState.ts    → all URL-backed state for the Builder (selected tools, compare A/B, collapsed slots)
  useIsMobile.ts        → responsive breakpoint detection
  useUser.ts            → Supabase Auth session + profile state
components/
  graph/
    ExploreGraph.tsx    → main graph view; viewMode: "grid" | "layers" | "3d"; uses useComparisonMode
    ExploreGraph3D.tsx  → Three.js 3D force graph (react-force-graph-3d, SSR-disabled)
    EnrichedEdge.tsx    → custom React Flow edge with how/achieves tooltip
    LaneLabel.tsx       → custom ReactFlow node type for swimlane lane backgrounds
    ToolNode.tsx        → custom node (collapsed 190px ↔ expanded 280px, CSS transition)
  panels/
    FilterPanel.tsx     → category + edge type toggles, search
    DetailPanel.tsx     → right slide-in tool profile
    ComparisonPanel.tsx → side-by-side tool comparison (used in /compare)
    StackHealthPanel.tsx → slot coverage + health summary for the Builder
  comparison/           → atomic cells used inside ComparisonPanel
    CategoryPill.tsx · ChooseIfCard.tsx · DescriptionCard.tsx · FreeTierCell.tsx
    LinksCard.tsx · PlanPills.tsx · Row.tsx · ToolPill.tsx · TypeBadge.tsx
  mobile/
    BottomSheet.tsx           → generic bottom sheet wrapper
    ToolDetailSheet.tsx       → tool detail view optimized for mobile
  ui/
    Navbar.tsx                → 56px, Logo component, icon tabs, route-aware right slot
    Logo.tsx                  → inline SVG 3-node graph logo on gradient rect
    GetStartedModal.tsx       → onboarding modal
    LandingAuthButton.tsx     → GitHub OAuth sign-in button (landing page)
    MyStackTray.tsx           → saved stacks tray (authenticated users)
    StackQuizModal.tsx        → quiz-to-stack modal
    SuggestToolModal.tsx      → tool suggestion form modal
    ToolUsageButton.tsx       → "I use this" production usage button
    WalkthroughOverlay.tsx    → product walkthrough overlay
data/
  tools.json            → 269 tools, 21 categories
  relationships.json    → ~549 edges (integrates-with / commonly-paired-with / competes-with)
  stacks.json           → 35 curated stacks with flow edges
  slots.json            → 20 slot types for the Builder
lib/
  types.ts              → all TS interfaces + getCategoryColor() + STACK_LAYERS + CATEGORIES
  constants.ts          → SITE_URL, GITHUB_URL, TOOL_COUNT, CATEGORY_COUNT, STACK_COUNT, RELATIONSHIP_COUNT
  graph.ts              → applyDagreLayout() + gridLayout() + swimlaneLayout()
  stackStory.ts         → generateStackStory() → { flow, prose }
  genomeAnalysis.ts     → stack genome detection + scoring logic
  graduationDetection.ts → detects when a genome score qualifies for graduation
  health.ts             → health score computation from GitHub signals
  github.ts             → GitHub API client (stars, last commit, archive status)
  quizScoring.ts        → quiz → stack scoring
  db.ts                 → Supabase client (server + browser)
  data-loaders.ts       → typed loaders for JSON data files
  metadata.ts           → per-route metadata helpers
  format.ts             → shared formatting utilities
  parseStack.ts         → URL ?s= param ↔ tool id array
  landing.ts            → landing-page search index/ranking, latest additions, popular comparisons
  data/
    tools.ts · stacks.ts · relationships.ts · slots.ts · counts.ts
scripts/
  sync-counts.mjs       → patches TOOL_COUNT / STACK_COUNT / RELATIONSHIP_COUNT in README.md + CLAUDE.md
  seed-db.ts            → seed remote Supabase
  seed-db-local.ts      → seed local Docker Postgres
  seed-data.ts          → shared seed data logic
public/
  favicon.svg           → same 3-node graph design as Logo
  llms.txt              → LLM crawler optimization
```

## Type system rules

All TypeScript types and interfaces live in `lib/types.ts`. It is the single source of truth.

- **Never use raw string literals for category IDs** — import and use the `CategoryId` union type.
- **Never hardcode category hex colors** — always call `getCategoryColor(id: CategoryId)` from `lib/types.ts`. Adding a new category means adding it to the `CATEGORIES` array there; the color propagates everywhere automatically.
- **When a type changes, update all call sites** — no casting, no intermediate adapters. The project is pre-1.0 so a clean sweep is always the right call.
- **`STACK_LAYERS` and `STACK_CLUSTERS`** are defined in `lib/types.ts`; do not duplicate them inline in components.

## Data integrity

`data/tools.json`, `data/relationships.json`, `data/stacks.json`, and `data/slots.json` are the source of truth. Every edit to these files must satisfy:

### tools.json constraints

- `id` — kebab-case, globally unique
- `category` — must be a valid `CategoryId` from `lib/types.ts`
- `slot` — must match an `id` in `data/slots.json`; if no slot fits, add one to slots.json first
- `type` — must be `"oss"` or `"commercial"` (never `null`)
- `github_stars` — `null` for commercial tools with no public repo; a number otherwise
- `health_score`, `last_synced_at`, `is_stale` — leave as `null` until the health pipeline populates them
- `cost_model` — optional; see coverage rules below. Kept separate from `pricing` by design: `pricing` is a display/marketing model (tier names, price strings for UI); `cost_model` is a computation model (numeric rates the simulator uses to project cost at scale)

### cost_model coverage (AIC-124)

128 of 207 tools have `cost_model` populated. The remaining 79 are excluded for one of two reasons:

**1. OSS / self-hosted free (~55 tools)** — `aider`, `pydantic-ai`, `mermaid`, `mlflow`, `browser-use`, etc.
These are `type: "oss"` with `pricing.free_tier: true`. The simulator infers `type: "free"` for these at runtime; no `cost_model` entry is needed.

**2. Opaque / enterprise-only pricing (~24 tools)** — `aha-ai`, `manus-ai`, `codegen`, `factory-ai`, etc.
Pricing is "contact sales", per-org negotiation, or invite-only. There is no public per-unit formula to model. Leave `cost_model` absent; the simulator will mark them as "pricing unavailable."

**When adding a new tool:**

- OSS/self-hosted → omit `cost_model`
- Commercial with published per-unit pricing → add `cost_model` (see `CostModel` in `lib/types.ts`)
- Commercial enterprise-only → omit `cost_model`

**When pricing changes:** update `pricing` and/or `cost_model` in `tools.json` + reseed. The nightly cron hashes both fields together, so any change to either automatically fires a `pricing_change` event on the next run.

### relationships.json constraints

- Both `source` and `target` must reference valid tool `id`s that exist in tools.json
- No orphaned references — adding or removing a tool requires auditing relationships

### After modifying data files

1. `make sync-counts` — patches counts in README.md and CLAUDE.md automatically
2. `make seed-validate` — validates JSON integrity without a DB connection; fix any errors before proceeding
3. `lib/constants.ts` derives `TOOL_COUNT`, `STACK_COUNT`, `RELATIONSHIP_COUNT` from the JSON at build time — never hardcode these in UI components, always import from `lib/constants.ts`

## Edge runtime & SSR rules

**Stale as of the Cloudflare migration (see "Deployment" above) — needs re-verification, not yet rewritten.** These routes used to declare `export const runtime = "edge"`, which has been removed everywhere (OpenNext-Cloudflare runs the whole app in a single Workers runtime — Vercel's edge/Node split doesn't exist the same way under it). What's unconfirmed is whether the underlying constraints below still bind, loosen, or need replacing with workerd-specific ones (`nodejs_compat` provides more Node API surface than Vercel's edge runtime ever did, but exactly how much hasn't been characterized here). Treat the list below as "these routes have historically been constrained, re-check before assuming either old or new rules":

- `app/badge/route.ts` — SVG badge endpoint
- `app/badge/tool/[toolId]/route.ts` — per-tool badge
- `app/opengraph-image.tsx` — root OG image
- `app/builder/opengraph-image.tsx` — builder OG image
- `app/stacks/opengraph-image.tsx` — stacks OG image
- `app/explore/og/route.tsx`, `app/stacks/og/route.tsx`, `app/builder/og/route.tsx`, `app/genome/og/route.tsx` — route-level OG handlers

Previously: no `require()`, no Node built-ins, no Supabase server client (edge-compatible client only). All of these were verified working end-to-end against the deployed Worker during the migration (staging smoke tests), so whatever the real constraint set turns out to be, the current code already satisfies it — this note is about keeping the documentation honest, not a sign anything is currently broken.

**Heavy browser libs that break SSR** must be lazily imported:

```ts
// Good — Three.js and react-force-graph-3d
const ExploreGraph3D = dynamic(() => import("./ExploreGraph3D"), { ssr: false });
```

Never import `react-force-graph-3d` at the top of a file that is server-rendered.

## Testing

Tests live in `__tests__/lib/` using **Vitest**. Run with `make test`.

When to add tests:

- New pure functions in `lib/` — always add a test
- New data-shape constants or lookup utilities — add coverage
- Bug fixes that had a specific repro case — add a regression test

When not to add tests:

- React components (no component tests currently; don't add a testing library for them without discussion)
- One-off scripts in `scripts/`

## Database & Supabase migrations

Migrations live in `supabase/migrations/`. Always scaffold new migrations with `make db-migrate name=<snake_case_name>`.

Workflow for any schema change:

1. `make db-migrate name=add_foo_column` — creates a timestamped migration file
2. Edit the generated SQL
3. `make db-push-local` — apply to local Postgres, verify `make run` still works
4. `make db-push` — promote to remote Supabase when satisfied
5. If you add a new column visible to the app, update the `Tool` / `Stack` interface in `lib/types.ts` and re-run `make typecheck`

Never edit migration files that have already been pushed to the remote — scaffold a new one instead.

### Component responsibility rules

Page-level client components (`GenomeClient`, `StacksClient`, `BuilderClient`) are thin shells — they wire state and layout but contain no business logic.

| Where                     | What                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `hooks/`                  | URL-backed state, multi-piece state machines (`useBuilderState`, `useComparisonMode`) |
| `lib/`                    | Pure functions with no React dependency                                               |
| `app/<route>/components/` | Sub-components owned by a single route                                                |
| `components/`             | Shared components used across multiple routes                                         |

Keep individual files under ~300 lines. When a file grows beyond that, extract a component or hook.

## Data shape (tools.json)

```ts
{ id, name, category, tagline, description, type: "oss"|"commercial",
  pricing: { free_tier, plans[] }, github_stars, slot, prominent,
  website_url, github_url, choose_if, provider,
  use_context: "dev-productivity"|"app-infrastructure"|"both",
  aliases: { npm[], pip[], env_vars[], config_files[] },  // Stack Genome detection signals
  added_at,       // ISO date — drives "New" badge; set when adding a tool
  health_score, last_synced_at, is_stale }  // populated by nightly sync pipeline; leave null when adding
```

## Category colors

Source of truth is `CATEGORIES` in `lib/types.ts`. Never hardcode these — always call `getCategoryColor(id)`.

| Category           | Label              | Color   |
| ------------------ | ------------------ | ------- |
| coding-assistants  | Coding Assistants  | #7c6bff |
| autonomous-agents  | Autonomous Agents  | #ff6b6b |
| agent-frameworks   | Agent Frameworks   | #fdcb6e |
| pipelines-rag      | Pipelines & RAG    | #26de81 |
| llm-infra          | LLM Infrastructure | #4ecdc4 |
| design             | Design & UI        | #ff9f43 |
| devops             | DevOps & CI/CD     | #fd9644 |
| docs               | Documentation      | #74b9ff |
| product-mgmt       | Product & PM       | #fd79a8 |
| mcp                | MCP Servers        | #a29bfe |
| prompt-eval        | Prompt & Eval      | #55efc4 |
| specifications     | Specifications     | #e17055 |
| fine-tuning        | Fine-tuning        | #e84393 |
| voice-ai           | Voice AI           | #00b894 |
| multimodal         | Multimodal         | #6c5ce7 |
| browser-automation | Browser Automation | #f0932b |

## Sharing system

Builder selections are URL-encoded as `?s=tool-id-1,tool-id-2,...`

- `app/builder/page.tsx` — uses `useSearchParams` + `useRouter` to read/write the `s` param; wrapped in `<Suspense>`
- `components/ui/Navbar.tsx` — "Share Stack" button copies `window.location.href` to clipboard, shows "Copied!" for 2s
- `app/builder/opengraph-image.tsx` — edge-runtime OG image generator; reads `?s=` param, renders tool pills on dark background
- `app/badge/route.ts` — edge-runtime SVG badge endpoint: `GET /badge?s=cursor,langgraph` → shields.io-style SVG

## Card design (ToolNode)

- Colored 2px top accent strip (full opacity when expanded, dimmed otherwise)
- **OSS tag**: `◆ Open Source` — green (#26de81), filled bg, shown whenever `type === "oss"`
- **Free Tier tag**: `✦ Free Tier` — teal (#00d4aa), filled bg, shown whenever `pricing.free_tier === true`
- Stars moved to top-right (next to category label)
- Plan price pill + "Visit ↗" link remain in bottom row (collapsed/expanded respectively)

## 3D Graph (ExploreGraph3D)

- Dynamically imported with `ssr: false` from ExploreGraph.tsx
- Wheel event interception at container level (capture phase) amplifies deltaY × 6 for responsive zoom
- d3 forces: `charge` with `strength(-60).distanceMax(150)`, `center` with `strength(0.8)`
- OrbitControls: `zoomSpeed = 3`, `enableDamping = true`, `dampingFactor = 0.08`
- Nodes: THREE.Sphere + SpriteText label above; selected node gets a ring
- Camera set to `z: 250` on first engine stop

## Authentication

Auth is handled by **Supabase Auth with GitHub OAuth**. No username/password login.

- `app/auth/callback/route.ts` — OAuth callback; exchanges the code for a session and redirects
- `hooks/useUser.ts` — session + profile state available client-side
- `lib/db.ts` — exports both the browser client (`createBrowserClient`) and server client (`createServerClient`)
- GitHub OAuth credentials are configured in the Supabase dashboard, not as env vars
- `Profile` type in `lib/types.ts` — mirrors `public.profiles` table (id, github_id, github_username, avatar_url)

## Environment variables

See `.env.example` at the project root. Never commit real secrets.

| Variable                                 | Required         | Purpose                                                         |
| ---------------------------------------- | ---------------- | --------------------------------------------------------------- |
| `NEXT_PUBLIC_POSTGRES_SUPABASE_URL`      | Yes              | Supabase project URL                                            |
| `NEXT_PUBLIC_POSTGRES_SUPABASE_ANON_KEY` | Yes              | Supabase anon key (public)                                      |
| `POSTGRES_SUPABASE_SERVICE_ROLE_KEY`     | Yes (server)     | Supabase service role key — never expose to client              |
| `DATABASE_URL`                           | Yes (local)      | Local Docker Postgres connection string                         |
| `POSTGRES_URL_NON_POOLING`               | Yes (migrations) | Direct connection for Supabase CLI / migrations                 |
| `GITHUB_TOKEN`                           | Yes              | GitHub API token for nightly health sync                        |
| `CRON_SECRET`                            | Yes              | Bearer token `worker.ts`'s `scheduled()` sends to `/api/cron/*` |
| `GOOGLE_AI_API_KEY`                      | Yes              | Google AI key for `/api/roast` and `/api/challenge`             |
| `NEXT_PUBLIC_SITE_URL`                   | Optional         | Overrides `aichitect.dev` for metadata/OG URLs                  |

The app falls back to static JSON data gracefully when Supabase env vars are absent (local dev without DB).

## Linear workflow

Linear is the source of truth for task tracking and prioritization.

- **Before answering "what's next" or starting any planned work** — check Linear first (`list_projects` + `list_issues`). Do not rely on memory files or this document for task status.
- **When documenting new tasks or plans** — create or update Linear issues first, before writing to any local file.

## Design file

The Pencil design file is `AIStack.pen`, located one directory above the project root (`../AIStack.pen`).

- Use the `pencil` MCP tools to read and edit it — never use `Read`, `Grep`, or `cat` on `.pen` files (contents are encrypted and only accessible via the MCP tools).
