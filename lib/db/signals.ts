import { sql } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";

type SignalPatch = Omit<typeof schema.toolSignals.$inferInsert, "tool_id" | "updated_at">;

/** Upsert one tool's signal row, touching only the given columns. */
export async function upsertSignals(db: Db, toolId: string, patch: SignalPatch): Promise<void> {
  await db
    .insert(schema.toolSignals)
    .values({ tool_id: toolId, ...patch })
    .onConflictDoUpdate({
      target: schema.toolSignals.tool_id,
      set: { ...patch, updated_at: sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` },
    });
}
