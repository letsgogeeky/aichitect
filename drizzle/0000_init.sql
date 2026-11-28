CREATE TABLE `ai_response_cache` (
	`cache_key` text PRIMARY KEY NOT NULL,
	`response` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_response_cache_expires_idx` ON `ai_response_cache` (`expires_at`);--> statement-breakpoint
CREATE TABLE `mcp_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tool` text NOT NULL,
	`called_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`duration_ms` integer,
	`success` integer NOT NULL,
	`tool_count` integer,
	`skipped_count` integer
);
--> statement-breakpoint
CREATE INDEX `mcp_events_called_at_idx` ON `mcp_events` (`called_at`);--> statement-breakpoint
CREATE INDEX `mcp_events_tool_idx` ON `mcp_events` (`tool`);--> statement-breakpoint
CREATE TABLE `production_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`github_username` text NOT NULL,
	`avatar_url` text,
	`tools` text DEFAULT '[]' NOT NULL,
	`stack_id` text,
	`company_name` text,
	`project_url` text,
	`reported_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `production_usage_user_stack_uniq` ON `production_usage` (`user_id`,`stack_id`) WHERE stack_id IS NOT NULL;--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`github_id` integer NOT NULL,
	`github_username` text NOT NULL,
	`avatar_url` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_github_id_unique` ON `profiles` (`github_id`);--> statement-breakpoint
CREATE TABLE `saved_stacks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`tool_ids` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `saved_stacks_user_idx` ON `saved_stacks` (`user_id`);--> statement-breakpoint
CREATE TABLE `tool_benchmark_history` (
	`id` text PRIMARY KEY NOT NULL,
	`tool_id` text NOT NULL,
	`recorded_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`ttft_p50_ms` integer,
	`output_tokens_per_second` integer,
	`ttfa_p50_ms` integer,
	`input_cost_per_1k` real,
	`output_cost_per_1k` real,
	`model_slug` text,
	`source` text DEFAULT 'artificial_analysis' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tool_benchmark_history_tool_recorded_idx` ON `tool_benchmark_history` (`tool_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `tool_events` (
	`id` text PRIMARY KEY NOT NULL,
	`tool_id` text NOT NULL,
	`type` text NOT NULL,
	`detected_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`old_hash` text,
	`new_hash` text,
	`metadata` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tool_events_detected_at_idx` ON `tool_events` (`detected_at`);--> statement-breakpoint
CREATE INDEX `tool_events_tool_type_idx` ON `tool_events` (`tool_id`,`type`,`detected_at`);--> statement-breakpoint
CREATE INDEX `tool_events_type_detected_idx` ON `tool_events` (`type`,`detected_at`);--> statement-breakpoint
CREATE TABLE `tool_incidents` (
	`id` text PRIMARY KEY NOT NULL,
	`tool_id` text NOT NULL,
	`external_id` text NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	`severity` text NOT NULL,
	`status` text NOT NULL,
	`title` text NOT NULL,
	`scope` text,
	`url` text NOT NULL,
	`last_synced_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tool_incidents_tool_external_uniq` ON `tool_incidents` (`tool_id`,`external_id`);--> statement-breakpoint
CREATE INDEX `tool_incidents_tool_started_idx` ON `tool_incidents` (`tool_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `tool_pricing_history` (
	`id` text PRIMARY KEY NOT NULL,
	`tool_id` text NOT NULL,
	`recorded_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`pricing` text NOT NULL,
	`cost_model` text,
	`pricing_hash` text NOT NULL,
	`diff` text
);
--> statement-breakpoint
CREATE INDEX `tool_pricing_history_tool_recorded_idx` ON `tool_pricing_history` (`tool_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `tool_signals` (
	`tool_id` text PRIMARY KEY NOT NULL,
	`github_stars` integer,
	`stars_delta` integer,
	`health_score` integer,
	`is_stale` integer,
	`repo_archived` integer,
	`last_synced_at` text,
	`pricing_hash` text,
	`ttft_p50_ms` integer,
	`output_tokens_per_second` integer,
	`cost_model` text,
	`benchmark_synced_at` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tool_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`tool_id` text NOT NULL,
	`stars` integer,
	`last_commit_at` text,
	`open_issues` integer,
	`forks` integer,
	`archived` integer DEFAULT false NOT NULL,
	`health_score` integer,
	`stars_delta` integer,
	`recorded_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tool_snapshots_tool_recorded_idx` ON `tool_snapshots` (`tool_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `tool_status_page` (
	`tool_id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`kind` text DEFAULT 'atlassian_statuspage' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tool_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`github_username` text NOT NULL,
	`avatar_url` text,
	`tool_id` text NOT NULL,
	`used_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tool_usage_user_tool_uniq` ON `tool_usage` (`user_id`,`tool_id`);--> statement-breakpoint
CREATE INDEX `tool_usage_tool_idx` ON `tool_usage` (`tool_id`);