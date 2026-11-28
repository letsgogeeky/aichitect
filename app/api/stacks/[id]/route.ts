import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";

type Params = { params: Promise<{ id: string }> };

// GET /api/stacks/[id] — fetch a single saved stack (owner only)
export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const [row] = await db.select().from(schema.savedStacks).where(eq(schema.savedStacks.id, id));
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (row.user_id !== userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(row);
}

// DELETE /api/stacks/[id] — delete a saved stack (owner only)
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  await db
    .delete(schema.savedStacks)
    .where(and(eq(schema.savedStacks.id, id), eq(schema.savedStacks.user_id, userId)));
  return new NextResponse(null, { status: 204 });
}
