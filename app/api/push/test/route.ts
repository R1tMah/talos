import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/agent/server";
import { sendPush } from "@/lib/push/sendPush";
import { vapid } from "@/lib/push/vapid";
import { createAdminClient } from "@/utils/supabase/admin";

/** "Send a test": one notification to this device ({ endpoint }), right away, quiet hours or not. */
export async function POST(req: Request) {
  const db = await ownerDb();
  if (!db) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!vapid()) return NextResponse.json({ error: "VAPID keys are not set" }, { status: 500 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  const endpoint = ((await req.json().catch(() => null)) as { endpoint?: unknown } | null)?.endpoint;
  if (typeof endpoint !== "string") return NextResponse.json({ error: "bad endpoint" }, { status: 400 });
  const sub = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("endpoint", endpoint).is("deleted_at", null).maybeSingle();
  if (sub.error) return NextResponse.json({ error: "couldn't read the subscription" }, { status: 500 });
  if (!sub.data) return NextResponse.json({ error: "This device isn't subscribed. Enable it first." }, { status: 404 });
  const r = await sendPush(admin, [sub.data], { title: "TALOS", body: "Test notification. Notifications work on this device.", tag: "test", url: "/settings/notifications" }, 600);
  if (r.ok) return NextResponse.json({ status: "sent" });
  if (r.gone) return NextResponse.json({ error: "The push service says this subscription is gone. Turn it off and enable it again." }, { status: 410 });
  return NextResponse.json({ error: "The push service refused it." }, { status: 502 });
}
