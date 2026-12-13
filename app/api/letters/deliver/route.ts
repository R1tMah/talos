import { NextResponse } from "next/server";
import { withoutDisabled } from "@/lib/access/withoutDisabled";
import { fromCron } from "@/lib/cronAuth";
import { renderLetter } from "@/lib/email/letter";
import { sendEmail } from "@/lib/email/send";
import { userEmail } from "@/lib/email/userEmail";
import { logCaught } from "@/lib/errors/logCaught";
import { letterEmailPictures, sweepDeletedLetterPictures } from "@/lib/letterPictures";
import { createAdminClient } from "@/utils/supabase/admin";

const PER_TICK = 10; // a backlog goes out over a few ticks rather than in one long request

/**
 * Future letters: pg_cron every 15 minutes (Bearer WATCH_CRON_SECRET, only when something
 * is due). Opens letters whose time has come, then emails up to 10 opened letters per tick
 * via SMTP to each active writer's Supabase Auth email. An email that fails is recorded on
 * the letter and retried next tick; the letter stays open in Talos either way. The proxy
 * lets this path through without a session; the secret check here decides.
 */
export async function POST(req: Request) {
  if (!fromCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });

  await admin.from("future_letters").update({ opened_at: new Date().toISOString() }).is("opened_at", null).lte("deliver_at", new Date().toISOString());

  const due = await admin.from("future_letters").select("id, user_id, body, written_at")
    .not("opened_at", "is", null).is("emailed_at", null).order("deliver_at");
  if (due.error) return NextResponse.json({ error: "couldn't read letters" }, { status: 500 });

  let active: Set<string>;
  try {
    active = new Set(await withoutDisabled(admin, [...new Set(due.data.map((l) => l.user_id))]));
  } catch {
    return NextResponse.json({ error: "couldn't read which accounts are disabled" }, { status: 500 });
  }
  const batch = due.data.filter((l) => active.has(l.user_id)).slice(0, PER_TICK);

  const settings = batch.length
    ? await admin.from("settings").select("user_id, timezone").in("user_id", [...new Set(batch.map((l) => l.user_id))])
    : { data: [], error: null };
  if (settings.error) return NextResponse.json({ error: "couldn't read settings" }, { status: 500 });
  const timezone = new Map(settings.data.map((s) => [s.user_id, s.timezone]));
  const emails = new Map<string, string>();

  let sent = 0;
  for (const letter of batch) {
    try {
      const pictures = await letterEmailPictures(admin, letter);
      const tz = timezone.get(letter.user_id);
      if (!tz) throw new Error("couldn't read the timezone");
      let to = emails.get(letter.user_id);
      if (!to) {
        to = await userEmail(admin, letter.user_id);
        emails.set(letter.user_id, to);
      }
      const mail = renderLetter(letter, tz, new URL(req.url).origin, pictures.cids);
      await sendEmail({ to, subject: mail.subject, text: mail.text, html: mail.html, inline: pictures.inline });
      await admin.from("future_letters").update({ emailed_at: new Date().toISOString(), email_error: null }).eq("id", letter.id).eq("user_id", letter.user_id);
      sent++;
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      await logCaught(req, e, { source: "cron", userId: letter.user_id });
      await admin.from("future_letters").update({ email_error: message }).eq("id", letter.id).eq("user_id", letter.user_id);
    }
  }
  // Pictures of deleted letters that are still there (a removal that failed): best effort.
  const pictureCleanup = await sweepDeletedLetterPictures(admin).then((left) => left.length, () => -1);
  return NextResponse.json({ sent, failed: batch.length - sent, pictureCleanup });
}
