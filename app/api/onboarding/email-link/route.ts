import { NextResponse } from "next/server";
import { featureSession } from "@/lib/features/featureSession";
import { canSendMail } from "@/lib/google/calendar";
import { NeedsMailAccess, sendToSelf } from "@/lib/google/gmail";
import { googleAccountFor } from "@/lib/google/googleAccountFor";
import { logCaught } from "@/lib/errors/logCaught";
import { laptopLink } from "@/lib/onboarding/laptopLink";

/**
 * "Email me the link" on the phone's Finish on your laptop card: the setup checklist link,
 * from the user's own Gmail to themselves, like the weekly email. GET says whether this
 * account can (Google on, connected, with the send grant), so the button only shows then.
 */
export async function GET() {
  const s = await featureSession("google");
  if (s instanceof NextResponse) return NextResponse.json({ canSend: false });
  const { data } = await s.db.rpc("google_status");
  return NextResponse.json({ canSend: canSendMail(data?.[0]?.scope) });
}

export async function POST(req: Request) {
  const s = await featureSession("google");
  if (s instanceof NextResponse) return s;
  const link = laptopLink(new URL(req.url).origin);
  const text = `Open this on your laptop to finish setting up Talos (connect Claude or Gemini, and the Chrome extension):\n\n${link}\n`;
  const html = `<p>Open this on your laptop to finish setting up Talos: connect Claude or Gemini, and the Chrome extension.</p><p><a href="${link}">${link}</a></p>`;
  try {
    await sendToSelf(googleAccountFor(s.userId), "Finish setting up Talos on your laptop", text, html);
    return NextResponse.json({ sent: true });
  } catch (e) {
    if (e instanceof NeedsMailAccess) return NextResponse.json({ error: "Reconnect Google to allow sending email." }, { status: 409 });
    await logCaught(req, e, { userId: s.userId });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't send." }, { status: 502 });
  }
}
