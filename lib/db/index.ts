import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema";

export type Db = DrizzleD1Database<typeof schema>;

/**
 * The D1 database for the current request, or null when there is no
 * Cloudflare context (vitest, `next build` prerendering, scripts).
 *
 * Callers treat null as "no runtime data": catalog reads fall back to the
 * bundled JSON and signal/user reads return empty results. In production and
 * in `next dev` (via initOpenNextCloudflareForDev) the binding always exists.
 *
 * Server-only — never import from a "use client" module.
 */
export function getDb(): Db | null {
  try {
    const { env } = getCloudflareContext();
    return env.DB ? drizzle(env.DB, { schema }) : null;
  } catch {
    return null;
  }
}

export { schema };

/**
 * Keep a fire-and-forget write alive past the response on Workers (without
 * ctx.waitUntil the isolate may be torn down before it settles). Errors are
 * logged, never thrown.
 */
export function runInBackground(label: string, work: Promise<unknown>): void {
  const guarded = work.catch((err) => console.error(`[${label}]`, err));
  try {
    getCloudflareContext().ctx.waitUntil(guarded);
  } catch {
    void guarded;
  }
}
