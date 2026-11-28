export const dynamic = "force-dynamic";

/**
 * Hourly cron: scrape vendor status pages (Atlassian Statuspage format),
 * upsert into tool_incidents, and emit incident_started / incident_resolved
 * events. Authorization: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`.
 * Schedule: hourly — see wrangler.jsonc triggers.crons.
 */

import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

// Atlassian Statuspage exposes /api/v2/incidents.json on every page.
// Impact values: 'none' | 'minor' | 'major' | 'critical' (per Statuspage docs).
interface StatuspageIncident {
  id: string;
  name: string;
  status: "investigating" | "identified" | "monitoring" | "resolved" | "postmortem";
  impact: "none" | "minor" | "major" | "critical";
  created_at: string;
  started_at: string | null;
  resolved_at: string | null;
  // Not always present — some Statuspage incidents (seen on Cohere) omit it.
  shortlink: string | null;
  components: { name: string }[];
}

interface StatuspageResponse {
  incidents: StatuspageIncident[];
}

const MAJOR_OR_WORSE = new Set(["major", "critical"]);

export async function GET(request: Request) {
  const authHeader = request.headers.get("Authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  if (!db) return Response.json({ error: "D1 binding (DB) unavailable" }, { status: 500 });
  const { toolIncidents: ti, toolEvents, toolStatusPages } = schema;

  const pages = await db.select().from(toolStatusPages).where(eq(toolStatusPages.enabled, true));

  let inserted = 0;
  let updated = 0;
  let reconciled = 0;
  let eventsFired = 0;
  const errors: string[] = [];

  for (const page of pages) {
    if (page.kind !== "atlassian_statuspage") {
      errors.push(`${page.tool_id}: unsupported kind ${page.kind}`);
      continue;
    }

    let body: StatuspageResponse;
    try {
      const res = await fetch(`${page.url.replace(/\/$/, "")}/api/v2/incidents.json`, {
        cache: "no-store",
        headers: { "User-Agent": "AIchitect/1.0 (+https://aichitect.dev)" },
      });
      if (!res.ok) {
        errors.push(`${page.tool_id}: HTTP ${res.status}`);
        continue;
      }
      body = (await res.json()) as StatuspageResponse;
    } catch (e) {
      errors.push(`${page.tool_id}: fetch failed — ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }

    for (const inc of body.incidents ?? []) {
      try {
        const started = inc.started_at ?? inc.created_at;
        if (!started) continue;

        // Statuspage occasionally omits `components` entirely on infra-wide incidents.
        const scope = (inc.components ?? []).map((c) => c.name);
        // tool_incidents.url is NOT NULL; fall back to the incident's own page.
        const url = inc.shortlink ?? `${page.url.replace(/\/$/, "")}/incidents/${inc.id}`;

        // Look up existing row to detect state transitions.
        const [existing] = await db
          .select({ id: ti.id, ended_at: ti.ended_at })
          .from(ti)
          .where(and(eq(ti.tool_id, page.tool_id), eq(ti.external_id, inc.id)));

        const payload = {
          tool_id: page.tool_id,
          external_id: inc.id,
          started_at: started,
          ended_at: inc.resolved_at,
          severity: inc.impact,
          status: inc.status,
          title: inc.name,
          scope,
          url,
          last_synced_at: new Date().toISOString(),
        };

        if (!existing) {
          await db.insert(ti).values(payload);
          inserted++;

          // Fire incident_started only for major-or-worse, only when the incident is still ongoing.
          if (MAJOR_OR_WORSE.has(inc.impact) && !inc.resolved_at) {
            await db.insert(toolEvents).values({
              tool_id: page.tool_id,
              type: "incident_started",
              old_hash: null,
              new_hash: null,
              metadata: {
                severity: inc.impact,
                title: inc.name,
                scope,
                url,
                started_at: started,
              },
            });
            eventsFired++;
          }
        } else {
          await db.update(ti).set(payload).where(eq(ti.id, existing.id));
          updated++;

          // Fire incident_resolved when ended_at transitions from null to a real timestamp.
          if (!existing.ended_at && inc.resolved_at && MAJOR_OR_WORSE.has(inc.impact)) {
            const durationMin = Math.round(
              (new Date(inc.resolved_at).getTime() - new Date(started).getTime()) / 60_000
            );
            await db.insert(toolEvents).values({
              tool_id: page.tool_id,
              type: "incident_resolved",
              old_hash: null,
              new_hash: null,
              metadata: {
                severity: inc.impact,
                title: inc.name,
                scope,
                url,
                started_at: started,
                ended_at: inc.resolved_at,
                duration_minutes: durationMin,
              },
            });
            eventsFired++;
          }
        }
      } catch (e) {
        errors.push(
          `${page.tool_id}/${inc.id ?? "?"}: ${e instanceof Error ? e.message : String(e)}`
        );
      }
    }

    // Vendors occasionally delete/replace an incident (e.g. a typo fix on their
    // end) without ever setting resolved_at — the old id just stops appearing
    // in the feed. Anything we still have marked ongoing that wasn't in this
    // fetch is reconciled as resolved so it doesn't stay "active" forever.
    const seenIds = new Set((body.incidents ?? []).map((inc) => inc.id));
    const ongoing = await db
      .select()
      .from(ti)
      .where(and(eq(ti.tool_id, page.tool_id), isNull(ti.ended_at)));

    for (const row of ongoing) {
      if (seenIds.has(row.external_id)) continue;

      const now = new Date().toISOString();
      try {
        await db
          .update(ti)
          .set({ ended_at: now, status: "resolved", last_synced_at: now })
          .where(eq(ti.id, row.id));
      } catch (e) {
        errors.push(
          `${page.tool_id}/${row.external_id}: reconcile ${e instanceof Error ? e.message : String(e)}`
        );
        continue;
      }
      reconciled++;

      if (MAJOR_OR_WORSE.has(row.severity)) {
        await db.insert(toolEvents).values({
          tool_id: page.tool_id,
          type: "incident_resolved",
          old_hash: null,
          new_hash: null,
          metadata: {
            severity: row.severity,
            title: row.title,
            scope: row.scope,
            url: row.url,
            started_at: row.started_at,
            ended_at: now,
            reconciled: true,
          },
        });
        eventsFired++;
      }
    }
  }

  console.log(
    `[sync-incidents] Done — pages: ${pages.length}, inserted: ${inserted}, updated: ${updated}, reconciled: ${reconciled}, events: ${eventsFired}, errors: ${errors.length}`
  );
  return Response.json({
    pages: pages.length,
    inserted,
    updated,
    reconciled,
    events_fired: eventsFired,
    errors,
  });
}
