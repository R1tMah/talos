import { NextResponse } from "next/server";
import { fromCron } from "@/lib/cronAuth";
import { recentChessGames } from "@/lib/push/recentChessGames";
import { runTick } from "@/lib/push/runTick";
import { vapid } from "@/lib/push/vapid";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * pg_cron's push tick, every 5 minutes (Bearer WATCH_CRON_SECRET): sends whatever push
 * notifications are due (lib/push/runTick.ts). The proxy lets this path through without
 * a session; the secret check here decides.
 */
export async function POST(req: Request) {
  if (!fromCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!vapid()) return NextResponse.json({ error: "VAPID keys are not set" }, { status: 500 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  try {
    const result = await runTick(admin, new Date(), recentChessGames);
    if (result.errors.length) console.error(`[push] ${result.errors.join("; ")}`);
    return NextResponse.json(result, { status: result.errors.length ? 500 : 200 });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e).slice(0, 300) }, { status: 500 });
  }
}
