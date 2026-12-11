import { NextResponse } from "next/server";
import { fromCron } from "@/lib/cronAuth";
import { forEachUser } from "@/lib/cron/forEachUser";
import { OWNER_ID } from "@/lib/ownerId";
import { recentChessGames } from "@/lib/push/recentChessGames";
import { runTick } from "@/lib/push/runTick";
import { vapid } from "@/lib/push/vapid";
import { createAdminClient } from "@/utils/supabase/admin";
import { serviceClientFor } from "@/utils/supabase/serviceClientFor";
import { userClient } from "@/utils/supabase/userClient";
import { logCaught } from "@/lib/errors/logCaught";

/**
 * pg_cron's push tick, every 5 minutes (Bearer WATCH_CRON_SECRET): sends whatever push
 * notifications are due (lib/push/runTick.ts), for each user with a device, one at a time.
 * The owner always runs, device or not, so their chess mark is cleared as before. The proxy
 * lets this path through without a session; the secret check here decides.
 */
export async function POST(req: Request) {
  if (!fromCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!vapid()) return NextResponse.json({ error: "VAPID keys are not set" }, { status: 500 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  const devices = await admin.from("push_subscriptions").select("user_id").is("deleted_at", null);
  if (devices.error) return NextResponse.json({ error: "couldn't read the devices" }, { status: 500 });
  const users = [...new Set([OWNER_ID, ...devices.data.map((d) => d.user_id)])];

  const now = new Date();
  const outcomes = await forEachUser(users, (userId) =>
    runTick({ userId, db: userClient(userId), svc: serviceClientFor(userId) }, now, userId === OWNER_ID ? recentChessGames : null));
  const errors = outcomes.flatMap((o) => (o.ok ? o.result.errors : [o.error]).map((e) => `${o.userId}: ${e}`));
  if (errors.length) console.error(`[push] ${errors.join("; ")}`);
  for (const o of outcomes) {
    for (const message of o.ok ? o.result.errors : [o.error]) await logCaught(req, null, { source: "cron", userId: o.userId, message });
  }
  const results = outcomes.map((o) => (o.ok ? { userId: o.userId, ...o.result } : { userId: o.userId, sent: [], errors: [o.error] }));
  return NextResponse.json({ users: results }, { status: errors.length ? 500 : 200 });
}
