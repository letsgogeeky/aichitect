import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";

// DELETE /api/account — erase the signed-in user's profile and everything they
// created. The client signs out afterwards; JWT sessions hold no server state.
export async function DELETE() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  // Child rows cascade from profiles, but delete them explicitly in one batch
  // so the erasure doesn't depend on FK enforcement being on.
  await db.batch([
    db.delete(schema.toolUsage).where(eq(schema.toolUsage.user_id, userId)),
    db.delete(schema.productionUsage).where(eq(schema.productionUsage.user_id, userId)),
    db.delete(schema.savedStacks).where(eq(schema.savedStacks.user_id, userId)),
    db.delete(schema.profiles).where(eq(schema.profiles.id, userId)),
  ]);
  return NextResponse.json({ ok: true });
}
