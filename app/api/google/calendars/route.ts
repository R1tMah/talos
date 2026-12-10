import { NextResponse } from "next/server";
import { featureSession } from "@/lib/features/featureSession";
import { canReadMail, canSendMail, canWrite, googleConfigured, listCalendars } from "@/lib/google/calendar";
import { googleAccountFor } from "@/lib/google/googleAccountFor";

/** Whether Google is connected, as whom, and the account's calendars (for picking which to show). */
export async function GET() {
  const s = await featureSession("google");
  if (s instanceof NextResponse) return s;
  const { db } = s;
  if (!googleConfigured()) return NextResponse.json({ configured: false, connected: false, calendars: [] });

  const { data: status } = await db.rpc("google_status");
  const account = status?.[0];
  if (!account) return NextResponse.json({ configured: true, connected: false, calendars: [] });

  const grants = {
    canWrite: canWrite(account.scope), canSendMail: canSendMail(account.scope), canReadMail: canReadMail(account.scope),
  };
  try {
    return NextResponse.json({ configured: true, connected: true, email: account.email, ...grants, calendars: await listCalendars(googleAccountFor(s.userId)) });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ configured: true, connected: true, email: account.email, ...grants, calendars: [], error: message.slice(0, 300) });
  }
}
