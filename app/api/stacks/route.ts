import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";

// GET /api/stacks — list the signed-in user's saved stacks
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const rows = await db
    .select()
    .from(schema.savedStacks)
    .where(eq(schema.savedStacks.user_id, userId))
    .orderBy(desc(schema.savedStacks.updated_at));
  return NextResponse.json(rows);
}

// POST /api/stacks — save a new stack
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  let body: { name?: string; tool_ids?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const name = body.name?.trim();
  const tool_ids = body.tool_ids;
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  if (!Array.isArray(tool_ids) || tool_ids.length === 0) {
    return NextResponse.json({ error: "tool_ids must be a non-empty array" }, { status: 400 });
  }

  const [row] = await db
    .insert(schema.savedStacks)
    .values({ user_id: userId, name, tool_ids })
    .returning();
  return NextResponse.json(row, { status: 201 });
}
