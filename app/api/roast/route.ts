import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { generateRoast, type RoastInput, type RoastOutput } from "@/lib/ai/roast";
import { buildAICacheKey, getAICachedResponse, setAICachedResponse } from "@/lib/ai/cache";

export const dynamic = "force-dynamic";

const MAX_TOOLS = 20;

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: RoastInput & { regenerate?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.tools || body.tools.length === 0) {
    return NextResponse.json({ error: "No tools provided" }, { status: 400 });
  }
  if (body.tools.length > MAX_TOOLS) {
    return NextResponse.json({ error: `Too many tools — max ${MAX_TOOLS}` }, { status: 400 });
  }

  const cacheKey = buildAICacheKey([
    "roast",
    [...body.tools].sort().join(","),
    body.tier,
    String(body.roastnessLevel ?? 3),
  ]);

  const cached = body.regenerate ? null : await getAICachedResponse<RoastOutput>(cacheKey);
  if (cached) return NextResponse.json(cached);

  try {
    const result = await generateRoast(body);
    setAICachedResponse(cacheKey, result);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "GOOGLE_AI_API_KEY not configured") {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (
      msg.includes("429") ||
      msg.toLowerCase().includes("quota") ||
      msg.toLowerCase().includes("rate")
    ) {
      return NextResponse.json(
        { error: "Rate limit reached. Try again in a moment." },
        { status: 429 }
      );
    }
    if (msg.toLowerCase().includes("timed out")) {
      return NextResponse.json({ error: "Request timed out. Try again." }, { status: 504 });
    }
    return NextResponse.json({ error: "Failed to generate roast. Try again." }, { status: 500 });
  }
}
