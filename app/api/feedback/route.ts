import { NextResponse } from "next/server";
import { feedbackInput } from "@/lib/feedback/feedbackInput";
import { feedbackPush } from "@/lib/feedback/feedbackPush";
import { OWNER_ID } from "@/lib/ownerId";
import { sendPush } from "@/lib/push/sendPush";
import { vapid } from "@/lib/push/vapid";
import { sessionUser } from "@/lib/sessionUser";
import { serviceClientFor } from "@/utils/supabase/serviceClientFor";

/**
 * Send feedback ({ message, path? }), from anyone signed in. Saved through the sender's own
 * session, so RLS files it as theirs; then the owner's devices get a push. A push that can't go
 * out (no VAPID keys, no device, a refusal) is logged and the feedback still counts as sent:
 * Settings > Feedback shows it either way.
 */
export async function POST(req: Request) {
  const me = await sessionUser();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const input = feedbackInput(await req.json().catch(() => null), req.headers.get("user-agent"));
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });

  const saved = await me.db.from("feedback")
    .insert({ ...input, app_version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? null })
    .select("id").single();
  if (saved.error) return NextResponse.json({ error: "Couldn't save it. Try again." }, { status: 500 });

  try {
    if (!vapid()) throw new Error("VAPID keys are not set");
    const svc = serviceClientFor(OWNER_ID);
    const subs = await svc.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", OWNER_ID).is("deleted_at", null);
    if (subs.error) throw new Error(`couldn't read the owner's devices: ${subs.error.message}`);
    await sendPush(svc, subs.data, feedbackPush(saved.data.id, me, input.message, input.path), 7 * 24 * 3600);
  } catch (e) {
    console.error(`[feedback] saved ${saved.data.id}, push failed: ${(e as Error).message}`);
  }
  return NextResponse.json({ status: "sent" });
}
