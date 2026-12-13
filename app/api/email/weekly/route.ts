import { NextResponse } from "next/server";
import { withoutDisabled } from "@/lib/access/withoutDisabled";
import { sessionUser } from "@/lib/agent/server";
import { fromCron } from "@/lib/cronAuth";
import { forEachUser } from "@/lib/cron/forEachUser";
import { sendEmail } from "@/lib/email/send";
import { userEmail } from "@/lib/email/userEmail";
import { gather, isDue, isItem, render } from "@/lib/email/weekly";
import { logCaught } from "@/lib/errors/logCaught";
import { createAdminClient } from "@/utils/supabase/admin";
import { userClient } from "@/utils/supabase/userClient";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
type Outcome = { status: number; body: Record<string, unknown> };

/**
 * The weekly email, sent via SMTP to each user's Supabase Auth email. Two callers:
 *   - pg_cron every 15 minutes (Bearer WATCH_CRON_SECRET): for every active user with
 *     Weekly email enabled, sends if it's their send day at or after their send hour in
 *     their timezone, and it hasn't gone out that day.
 *   - a user's "Send test email" button: sends now, without counting as this week's.
 *     With {"preview": true} it sends nothing and returns the subject and HTML instead.
 * The proxy lets this path through without a session; the checks here decide.
 *
 * Their entries are read as them (RLS); the service key lists eligible users, reads their
 * Auth email, and stamps the send, naming the user.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  const origin = new URL(req.url).origin;
  if (!fromCron(req)) {
    const s = await sessionUser();
    if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const preview = (await req.json().catch(() => ({})) as { preview?: unknown }).preview === true;
    const out = await weeklyFor(admin, s.userId, origin, preview ? "preview" : "test");
    if (out.status >= 500) await logCaught(req, null, { userId: s.userId, message: String(out.body.error ?? "failed") });
    return NextResponse.json(out.body, { status: out.status });
  }
  const { data: enabledRows, error: enabledErr } = await admin.from("weekly_email").select("user_id").eq("enabled", true);
  if (enabledErr) return NextResponse.json({ error: `couldn't read weekly email settings: ${enabledErr.message}` }, { status: 500 });
  let users: string[];
  try {
    users = await withoutDisabled(admin, enabledRows.map((r) => r.user_id));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  const outcomes = await forEachUser(users, (userId) => weeklyFor(admin, userId, origin, "cron"));
  const results = outcomes.map((o) => (o.ok ? { userId: o.userId, status: o.result.status, ...o.result.body } : { userId: o.userId, status: 500, error: o.error }));
  for (const r of results) if (r.status >= 500) await logCaught(req, null, { source: "cron", userId: r.userId, message: String(r.error ?? "failed") });
  return NextResponse.json({ users: results }, { status: results.some((r) => r.status >= 500) ? 500 : 200 });
}

async function weeklyFor(admin: Admin, userId: string, origin: string, mode: "cron" | "test" | "preview"): Promise<Outcome> {
  const cron = mode === "cron";
  let db;
  try {
    db = userClient(userId);
  } catch {
    return { status: 500, body: { error: "SUPABASE_JWT_SIGNING_KEY is not set" } };
  }

  const [cfg, settings] = await Promise.all([
    db.from("weekly_email").select("*").eq("id", 1).single(),
    db.from("settings").select("timezone").eq("id", 1).single(),
  ]);
  if (cfg.error || settings.error) return { status: 500, body: { error: "couldn't read settings" } };
  const tz = settings.data.timezone;

  let sendDay: string | null = null;
  if (cron) {
    if (!cfg.data.enabled) return { status: 200, body: { sent: false, why: "off" } };
    const due = isDue(tz, cfg.data.last_sent_on, new Date(), { day: cfg.data.send_day, hour: cfg.data.send_hour });
    if (!due.due) return { status: 200, body: { sent: false, why: "not due" } };
    sendDay = due.day;
  }

  try {
    const data = await gather(db, cfg.data.sections.filter(isItem), tz);
    const mail = render(data, origin, { hideEmpty: cfg.data.hide_empty });
    if (mode === "preview") return { status: 200, body: { subject: mail.subject, html: mail.html } };
    const to = await userEmail(admin, userId);
    await sendEmail({ to, subject: cron ? mail.subject : `[Test] ${mail.subject}`, text: mail.text, html: mail.html });
    if (sendDay) await admin.from("weekly_email").update({ last_sent_on: sendDay, last_error: null }).eq("user_id", userId);
    return { status: 200, body: { sent: true } };
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    // Not marked sent: the next tick tries again. The error shows in Settings.
    if (cron) await admin.from("weekly_email").update({ last_error: message }).eq("user_id", userId);
    return { status: cron ? 500 : 502, body: { error: message } };
  }
}
