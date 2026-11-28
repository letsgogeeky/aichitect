// Bindings declared in wrangler.jsonc — keep in sync when adding bindings.
//
// Hand-written rather than `wrangler types` output on purpose: the generated
// file also declares the full Workers runtime as globals, which overrides DOM
// types app-wide (e.g. Response.json() becomes Promise<unknown> in client
// components). Only the binding shapes are needed here.
interface CloudflareEnv {
  DB: import("drizzle-orm/d1").AnyD1Database;
  ASSETS: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  SELF: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  SITE_URL: string;
  CRON_SECRET?: string;
  AUTH_SECRET?: string;
  AUTH_GITHUB_ID?: string;
  AUTH_GITHUB_SECRET?: string;
  GITHUB_TOKEN?: string;
  GOOGLE_AI_API_KEY?: string;
  ARTIFICIAL_ANALYSIS_API_KEY?: string;
}
