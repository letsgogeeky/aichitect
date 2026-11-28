import { createHash } from "crypto";
import { and, eq, gt } from "drizzle-orm";
import { getDb, runInBackground, schema } from "@/lib/db";

/**
 * Returns a SHA-256 hex string over the joined parts.
 * Use to build deterministic cache keys from variable-length inputs.
 */
export function buildAICacheKey(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

export async function getAICachedResponse<T>(cacheKey: string): Promise<T | null> {
  const db = getDb();
  if (!db) return null;
  const { aiResponseCache: c } = schema;
  try {
    const [row] = await db
      .select({ response: c.response })
      .from(c)
      .where(and(eq(c.cache_key, cacheKey), gt(c.expires_at, new Date().toISOString())));
    return (row?.response as T) ?? null;
  } catch {
    return null;
  }
}

/** Fire-and-forget: caching must never delay or fail the AI response. */
export function setAICachedResponse<T>(cacheKey: string, response: T, ttlSeconds = 86400): void {
  const db = getDb();
  if (!db) return;
  const expires_at = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  runInBackground(
    "ai-cache",
    db
      .insert(schema.aiResponseCache)
      .values({ cache_key: cacheKey, response, expires_at })
      .onConflictDoUpdate({
        target: schema.aiResponseCache.cache_key,
        set: { response, expires_at },
      })
  );
}
