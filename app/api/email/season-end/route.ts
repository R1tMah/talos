import { NextResponse } from "next/server";
import { withoutDisabled } from "@/lib/access/withoutDisabled";
import { sessionUser } from "@/lib/agent/server";
import { fromCron } from "@/lib/cronAuth";
import { forEachUser } from "@/lib/cron/forEachUser";
import { addDays, logicalDateIn } from "@/lib/date";
import { seasonEndEmail, type SeasonEndKind } from "@/lib/email/seasonEndEmail";
import { sendEmail } from "@/lib/email/send";
import { userEmail } from "@/lib/email/userEmail";
import { logCaught } from "@/lib/errors/logCaught";
import { createAdminClient } from "@/utils/supabase/admin";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
type Due = { user_id: string; season_id: string; season_name: string; starts_on: string | null; ends_on: string; kind: string; today: string };

/**
 * The end-of-season email. Two callers:
 *   - pg_cron (Bearer WATCH_CRON_SECRET), when season_end_email_due() lists anyone: sends each
 *     one, claiming the send first (emailed_at or nudged_at) so two ticks can't both send it, and
 *     giving the claim back with last_error when sending fails, so the next tick tries again.
 *   - the owner's Settings > Simulate end of season: {"seasonId", "preview": true} returns the
 *     subject and HTML for one of their seasons as if it ended yesterday; without "preview" it
 *     sends that to the owner only, marked [Test], and records nothing. Anyone else gets 403.
 * Only a season's name and dates are ever read: never its plan, updates or reviews.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  const origin = new URL(req.url).origin;

  if (!fromCron(req)) {
    const s = await sessionUser();
    if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const owner = await s.db.rpc("is_owner");
    if (owner.error || owner.data !== true) return NextResponse.json({ error: "owner only" }, { status: 403 });
    const body = (await req.json().catch(() => ({}))) as { seasonId?: unknown; preview?: unknown };
    if (typeof body.seasonId !== "string") return NextResponse.json({ error: "seasonId is required" }, { status: 400 });
    const season = await s.db.from("seasons").select("name, starts_on, ends_on").eq("id", body.seasonId).is("deleted_at", null).maybeSingle();
    if (season.error) return NextResponse.json({ error: "couldn't read the season" }, { status: 500 });
    if (!season.data) return NextResponse.json({ error: "no such season" }, { status: 404 });
    const settings = await s.db.from("settings").select("timezone").eq("id", 1).single();
    if (settings.error) return NextResponse.json({ error: "couldn't read settings" }, { status: 500 });
    // As if it had just ended: yesterday, or on its end date when it has one.
    const endsOn = season.data.ends_on ?? addDays(logicalDateIn(settings.data.timezone), -1);
    const mail = seasonEndEmail(
      { name: season.data.name, startsOn: season.data.starts_on, endsOn },
      { today: addDays(endsOn, 1), kind: "first", appUrl: origin },
    );
    if (body.preview === true) return NextResponse.json({ subject: mail.subject, html: mail.html });
    try {
      await sendEmail({ to: await userEmail(admin, s.userId), subject: `[Test] ${mail.subject}`, text: mail.text, html: mail.html });
      return NextResponse.json({ sent: true });
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      await logCaught(req, null, { userId: s.userId, message });
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }

  const due = await admin.rpc("season_end_email_due");
  if (due.error) return NextResponse.json({ error: `couldn't read who is due: ${due.error.message}` }, { status: 500 });
  const rows = (due.data ?? []) as Due[];
  let allowed: Set<string>;
  try {
    allowed = new Set(await withoutDisabled(admin, [...new Set(rows.map((r) => r.user_id))]));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  const byUser = new Map(rows.filter((r) => allowed.has(r.user_id)).map((r) => [r.user_id, r]));
  const outcomes = await forEachUser([...byUser.keys()], (userId) => sendOne(admin, byUser.get(userId)!, origin));
  const results = outcomes.map((o) => (o.ok ? { userId: o.userId, ...o.result } : { userId: o.userId, status: 500, error: o.error }));
  for (const r of results) if (r.status >= 500) await logCaught(req, null, { source: "cron", userId: r.userId, message: String(r.error ?? "failed") });
  return NextResponse.json({ users: results }, { status: results.some((r) => r.status >= 500) ? 500 : 200 });
}

async function sendOne(admin: Admin, d: Due, origin: string): Promise<{ status: number; sent?: boolean; why?: string; error?: string }> {
  const kind: SeasonEndKind = d.kind === "nudge" ? "nudge" : "first";
  const col: "emailed_at" | "nudged_at" = kind === "first" ? "emailed_at" : "nudged_at";
  const key = { user_id: d.user_id, season_id: d.season_id, ends_on: d.ends_on };
  const made = await admin.from("season_endings").upsert(key, { onConflict: "user_id,season_id,ends_on", ignoreDuplicates: true });
  if (made.error) return { status: 500, error: `couldn't record the send: ${made.error.message}` };
  const claim = await admin.from("season_endings").update(col === "emailed_at" ? { emailed_at: new Date().toISOString(), last_error: null } : { nudged_at: new Date().toISOString(), last_error: null })
    .eq("user_id", d.user_id).eq("season_id", d.season_id).eq("ends_on", d.ends_on)
    .is(col, null).is("recap_seen_at", null).select("id");
  if (claim.error) return { status: 500, error: `couldn't record the send: ${claim.error.message}` };
  if (!claim.data?.length) return { status: 200, sent: false, why: "already sent or seen" };

  try {
    const mail = seasonEndEmail({ name: d.season_name, startsOn: d.starts_on, endsOn: d.ends_on }, { today: d.today, kind, appUrl: origin });
    await sendEmail({ to: await userEmail(admin, d.user_id), subject: mail.subject, text: mail.text, html: mail.html });
    return { status: 200, sent: true };
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await admin.from("season_endings").update(col === "emailed_at" ? { emailed_at: null, last_error: message } : { nudged_at: null, last_error: message })
      .eq("user_id", d.user_id).eq("season_id", d.season_id).eq("ends_on", d.ends_on);
    return { status: 500, error: message };
  }
}
