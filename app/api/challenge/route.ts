import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { generateChallenge, type ChallengeInput, type ChallengeOutput } from "@/lib/ai/challenge";
import { buildAICacheKey, getAICachedResponse, setAICachedResponse } from "@/lib/ai/cache";

export const dynamic = "force-dynamic";

const MAX_SLOTS = 20;

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: ChallengeInput & { regenerate?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.filledSlots || body.filledSlots.length === 0) {
    return NextResponse.json({ error: "No tools to challenge" }, { status: 400 });
  }
  if (body.filledSlots.length > MAX_SLOTS) {
    return NextResponse.json({ error: `Too many tools — max ${MAX_SLOTS}` }, { status: 400 });
  }

  const cacheKey = buildAICacheKey([
    "challenge",
    [...body.filledSlots]
      .map((s) => s.toolName)
      .sort()
      .join(","),
    body.archetype,
    body.tier,
  ]);

  const cached = body.regenerate ? null : await getAICachedResponse<ChallengeOutput>(cacheKey);
  if (cached) return NextResponse.json(cached);

  try {
    const result = await generateChallenge(body);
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
    return NextResponse.json(
      { error: "Failed to generate challenges. Try again." },
      { status: 500 }
    );
  }
}
