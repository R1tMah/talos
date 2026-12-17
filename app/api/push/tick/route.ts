import { NextResponse } from "next/server";
import { fromCron } from "@/lib/cronAuth";
import { withoutDisabled } from "@/lib/access/withoutDisabled";
import { forEachUser } from "@/lib/cron/forEachUser";
import { recentChessGames } from "@/lib/push/recentChessGames";
import { runTick } from "@/lib/push/runTick";
import { vapid } from "@/lib/push/vapid";
import { createAdminClient } from "@/utils/supabase/admin";
import { serviceClientFor } from "@/utils/supabase/serviceClientFor";
import { userClient } from "@/utils/supabase/userClient";
import { logCaught } from "@/lib/errors/logCaught";

/**
 * pg_cron's push tick, every 15 minutes (Bearer WATCH_CRON_SECRET): sends whatever push
 * notifications are due (lib/push/runTick.ts), for each user with a device, one at a time.
 * A user with a chess.com username runs device or not, so their chess mark is cleared, and
 * only they get chess notifications, for their own games. The proxy lets this path through
 * without a session; the secret check here decides.
 */
export async function POST(req: Request) {
  if (!fromCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!vapid()) return NextResponse.json({ error: "VAPID keys are not set" }, { status: 500 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  const [devices, chess] = await Promise.all([
    admin.from("push_subscriptions").select("user_id").is("deleted_at", null),
    admin.from("settings").select("user_id, chess_username").not("chess_username", "is", null),
  ]);
  if (devices.error) return NextResponse.json({ error: "couldn't read the devices" }, { status: 500 });
  if (chess.error) return NextResponse.json({ error: "couldn't read the chess usernames" }, { status: 500 });
  const chessOf = new Map(chess.data.map((c) => [c.user_id, c.chess_username!]));
  let users: string[];
  try {
    users = await withoutDisabled(admin, [...new Set([...chessOf.keys(), ...devices.data.map((d) => d.user_id)])]);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "couldn't read the disabled accounts" }, { status: 500 });
  }

  const now = new Date();
  const outcomes = await forEachUser(users, (userId) =>
    runTick({ userId, db: userClient(userId), svc: serviceClientFor(userId) }, now,
      chessOf.has(userId) ? (at: Date) => recentChessGames(chessOf.get(userId)!, at) : null));
  const errors = outcomes.flatMap((o) => (o.ok ? o.result.errors : [o.error]).map((e) => `${o.userId}: ${e}`));
  if (errors.length) console.error(`[push] ${errors.join("; ")}`);
  for (const o of outcomes) {
    for (const message of o.ok ? o.result.errors : [o.error]) await logCaught(req, null, { source: "cron", userId: o.userId, message });
  }
  const results = outcomes.map((o) => (o.ok ? { userId: o.userId, ...o.result } : { userId: o.userId, sent: [], errors: [o.error] }));
  return NextResponse.json({ users: results }, { status: errors.length ? 500 : 200 });
}
