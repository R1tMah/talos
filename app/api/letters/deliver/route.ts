import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { renderLetter } from "@/lib/email/letter";
import { sendToSelf } from "@/lib/google/gmail";
import { letterEmailPictures, sweepDeletedLetterPictures } from "@/lib/letterPictures";
import { usersWithFeature } from "@/lib/features/usersWithFeature";
import { logCaught } from "@/lib/errors/logCaught";
import { createAdminClient } from "@/utils/supabase/admin";

const fromCron = (req: Request) => {
  const secret = process.env.WATCH_CRON_SECRET;
  const sent = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || !sent) return false;
  const a = Buffer.from(sent), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
};

const PER_TICK = 10; // a backlog goes out over a few ticks rather than in one long request

/**
 * Future letters: pg_cron every 15 minutes (Bearer WATCH_CRON_SECRET, only when something
 * is due). Opens letters whose time has come, then emails each opened letter that hasn't
 * been emailed. An email that fails is recorded on the letter and retried next tick; the
 * letter stays open in Talos either way. The proxy lets this path through without a
 * session; the secret check here decides.
 *
 * Opening is everyone's (the service key, over every user's letters, as open_due_letters
 * does). Emailing goes through each writer's own Gmail, so only the letters of users with
 * Google on are emailed (future_letters_tick waits on the same); every write names the user.
 */
export async function POST(req: Request) {
  if (!fromCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });

  await admin.from("future_letters").update({ opened_at: new Date().toISOString() }).is("opened_at", null).lte("deliver_at", new Date().toISOString());

  let users: string[];
  try {
    users = await usersWithFeature(admin, "google");
  } catch {
    return NextResponse.json({ error: "couldn't read who has Google on" }, { status: 500 });
  }
  const due = await admin.from("future_letters").select("id, user_id, body, written_at").not("opened_at", "is", null).is("emailed_at", null)
    .in("user_id", users).order("deliver_at").limit(PER_TICK);
  if (due.error) return NextResponse.json({ error: "couldn't read letters" }, { status: 500 });
  const settings = due.data.length
    ? await admin.from("settings").select("user_id, timezone").in("user_id", [...new Set(due.data.map((l) => l.user_id))])
    : { data: [], error: null };
  if (settings.error) return NextResponse.json({ error: "couldn't read settings" }, { status: 500 });
  const timezone = new Map(settings.data.map((s) => [s.user_id, s.timezone]));

  let sent = 0;
  for (const letter of due.data) {
    try {
      const pictures = await letterEmailPictures(admin, letter);
      const tz = timezone.get(letter.user_id);
      if (!tz) throw new Error("couldn't read the timezone");
      const mail = renderLetter(letter, tz, new URL(req.url).origin, pictures.cids);
      await sendToSelf({ admin, userId: letter.user_id }, mail.subject, mail.text, mail.html, pictures.inline);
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
  return NextResponse.json({ sent, failed: due.data.length - sent, pictureCleanup });
}
