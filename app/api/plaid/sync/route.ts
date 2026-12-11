import { NextResponse } from "next/server";
import { fromCron } from "@/lib/cronAuth";
import { usersWithFeature } from "@/lib/features/usersWithFeature";
import { clients, isUuid, userClients } from "@/lib/plaid/route";
import { syncAll } from "@/lib/plaid/sync";

/**
 * Syncs Plaid: every connection for this environment, or { id } for one. Two callers:
 *   - "Sync now" in Finances: the signed-in user's connections, with their Plaid switch on.
 *   - pg_cron once a day (Bearer WATCH_CRON_SECRET), before the nightly net worth snapshot:
 *     the connections of every user with Plaid on.
 */
export async function POST(req: Request) {
  const c = fromCron(req) ? clients() : await userClients();
  if (c instanceof NextResponse) return c;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (body.id != null && !isUuid(body.id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  try {
    const userIds = "userId" in c ? [c.userId as string] : await usersWithFeature(c.admin, "plaid");
    return NextResponse.json({ results: await syncAll(c.admin, c.plaid, c.env, userIds, body.id ? [body.id as string] : undefined) });
  } catch {
    return NextResponse.json({ error: "sync failed" }, { status: 500 });
  }
}
