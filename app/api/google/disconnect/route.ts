import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/agent/server";
import { disconnect } from "@/lib/google/calendar";
import { googleAccountFor } from "@/lib/google/googleAccountFor";

/**
 * Revokes Talos's Google access, deletes the stored token and turns the inbox scan off. Allowed with the switch off
 * too: turning Google off shouldn't keep a user from removing what they connected.
 */
export async function POST() {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const acct = googleAccountFor(s.userId);
    // First, so a failure leaves Google connected to retry. Reconnecting Google for Calendar later
    // grants mail reading again; the inbox scan waits for the user to turn it back on
    // (set_inbox_scan) rather than resuming by itself.
    const { error } = await acct.admin.from("inbox_scan").update({ enabled: false, updated_at: new Date().toISOString() }).eq("user_id", s.userId);
    if (error) throw error;
    await disconnect(acct);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "disconnect failed" }, { status: 500 });
  }
}
