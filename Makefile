COMPOSE = docker compose

.PHONY: help run down restart build rebuild logs shell typecheck lint format check test sync-counts seed-validate db-generate db-migrate-local db-migrate db-reset-local deploy

help: ## Show this help
	@awk 'BEGIN {FS = ":.*##"} /^[a-zA-Z_-]+:.*##/ { printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

run: ## Start the dev server (applies local D1 migrations, then tails logs)
	$(COMPOSE) run --rm app npx wrangler d1 migrations apply aichitect --local
	$(COMPOSE) up -d
	$(COMPOSE) logs -f app

down: ## Stop and remove containers
	$(COMPOSE) down

restart: ## Restart containers without rebuilding
	$(COMPOSE) restart

build: ## Build image (after package.json changes run 'make rebuild' instead)
	$(COMPOSE) build

rebuild: ## Full rebuild: install packages, build image, wipe volumes, start fresh
	docker run --rm -v "$(PWD):/app" -w /app node:22-bookworm-slim npm install
	$(COMPOSE) build
	$(COMPOSE) down -v
	$(COMPOSE) up -d
	@echo "→ http://localhost:3002"

logs: ## Tail container logs
	$(COMPOSE) logs -f

shell: ## Open a shell inside the running container
	$(COMPOSE) exec app sh

typecheck: ## Run TypeScript type check inside container
	$(COMPOSE) run --rm app npx tsc --noEmit

lint: ## Run ESLint inside container
	$(COMPOSE) run --rm app npx eslint .

format: ## Format all files with Prettier inside container
	$(COMPOSE) run --rm app npx prettier --write .

test: ## Run tests with Vitest inside container
	$(COMPOSE) run --rm app npx vitest run

audit: ## Check for high/critical npm vulnerabilities not in the allowlist
	$(COMPOSE) run --rm app node scripts/audit-check.mjs

check: lint typecheck test audit ## Run all checks (lint + typecheck + test + audit)

sync-counts: ## Sync tool/category/stack counts into README.md and CLAUDE.md
	node scripts/sync-counts.mjs

seed-validate: ## Validate data/*.json integrity (orphans, scope, lifecycle)
	$(COMPOSE) run --rm app npx tsx scripts/validate-data.ts

# ── D1 database ───────────────────────────────────────────────────────────────
# Schema lives in lib/db/schema.ts; drizzle-kit writes SQL migrations into
# drizzle/, wrangler applies them. Local state is .wrangler/state (shared with
# `next dev` through initOpenNextCloudflareForDev).
#
#   make db-generate name=add_foo   # after editing lib/db/schema.ts
#   make db-migrate-local           # apply to the local D1
#   make db-migrate                 # apply to production D1 (host; needs wrangler auth)

db-generate: ## Generate a migration from lib/db/schema.ts: make db-generate name=add_foo
	@test -n "$(name)" || (echo "Usage: make db-generate name=your_migration_name" && exit 1)
	$(COMPOSE) run --rm app npx drizzle-kit generate --name $(name)

db-migrate-local: ## Apply pending migrations to the local D1
	$(COMPOSE) run --rm app npx wrangler d1 migrations apply aichitect --local

db-migrate: ## Apply pending migrations to production D1 (runs on the HOST)
	npx wrangler d1 migrations apply aichitect --remote

db-reset-local: ## Wipe the local D1 and re-apply all migrations (destructive, local only)
	rm -rf .wrangler/state/v3/d1
	$(MAKE) db-migrate-local

deploy: ## Deploy to Cloudflare Workers (aichitect-web). Runs on the HOST, not Docker. Flags: make deploy args="-y --skip-checks"
	@scripts/deploy.sh $(args)
