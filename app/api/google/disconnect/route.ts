import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/agent/server";
import { disconnect } from "@/lib/google/calendar";
import { googleAccountFor } from "@/lib/google/googleAccountFor";

/**
 * Revokes Talos's Google access and deletes the stored token. Allowed with the switch off
 * too: turning Google off shouldn't keep a user from removing what they connected.
 */
export async function POST() {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    await disconnect(googleAccountFor(s.userId));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "disconnect failed" }, { status: 500 });
  }
}
