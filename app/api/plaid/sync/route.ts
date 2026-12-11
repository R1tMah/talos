import { NextResponse } from "next/server";
import { fromCron } from "@/lib/cronAuth";
import { clients, isUuid, ownerClients } from "@/lib/plaid/route";
import { syncAll } from "@/lib/plaid/sync";
import { logCaught } from "@/lib/errors/logCaught";
import { OWNER_ID } from "@/lib/ownerId";

/**
 * Syncs Plaid: every connection for this environment, or { id } for one. Two callers:
 *   - "Sync now" in Finances (the owner's session).
 *   - pg_cron once a day (Bearer WATCH_CRON_SECRET), before the nightly net worth snapshot.
 */
export async function POST(req: Request) {
  const cron = fromCron(req);
  const c = cron ? clients() : await ownerClients();
  if (c instanceof NextResponse) return c;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (body.id != null && !isUuid(body.id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const source = cron ? "cron" : "server";
  try {
    const results = await syncAll(c.admin, c.plaid, c.env, body.id ? [body.id as string] : undefined);
    // A connection that failed is marked on it in Finances, which the owner may not open for days.
    for (const r of results) if (!r.ok) await logCaught(req, null, { source, userId: OWNER_ID, message: `plaid sync: ${r.error ?? "failed"}` });
    return NextResponse.json({ results });
  } catch (e) {
    await logCaught(req, e, { source, userId: OWNER_ID });
    return NextResponse.json({ error: "sync failed" }, { status: 500 });
  }
}
