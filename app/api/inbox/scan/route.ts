import { NextResponse } from "next/server";
import { fromCron } from "@/lib/cronAuth";
import { forEachUser } from "@/lib/cron/forEachUser";
import { featureSession } from "@/lib/features/featureSession";
import { usersWithFeature } from "@/lib/features/usersWithFeature";
import { withoutAiOff } from "@/lib/access/withoutAiOff";
import { scanInbox } from "@/lib/scanInbox";
import { logCaught } from "@/lib/errors/logCaught";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Inbox updates (lib/scanInbox.ts). Two callers:
 *   - pg_cron every 15 minutes (Bearer WATCH_CRON_SECRET): every user with Google on and
 *     their scan on, one at a time, except those whose AI is off (Claude labels each email).
 *   - a user's "Scan now": theirs, with Google on.
 * The proxy lets this path through without a session; the checks here decide.
 */
export async function POST(req: Request) {
  if (!fromCron(req)) {
    const s = await featureSession("google");
    if (s instanceof NextResponse) return s;
    try {
      const out = await scanInbox(s.userId, false);
      return NextResponse.json(out.body, { status: out.status });
    } catch (e) {
      await logCaught(req, e, { userId: s.userId });
      return NextResponse.json({ error: String((e as Error)?.message ?? e).slice(0, 300) }, { status: 500 });
    }
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  let users: string[];
  try {
    users = await withoutAiOff(admin, await usersWithFeature(admin, "google"));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  const outcomes = await forEachUser(users, (userId) => scanInbox(userId, true));
  const results = outcomes.map((o) => (o.ok ? { userId: o.userId, status: o.result.status, ...o.result.body } : { userId: o.userId, status: 500, error: o.error }));
  for (const r of results) if (r.status >= 500) await logCaught(req, null, { source: "cron", userId: r.userId, message: String(r.error ?? "failed") });
  return NextResponse.json({ users: results }, { status: results.some((r) => r.status >= 500) ? 500 : 200 });
}
