import type { Db } from "../agent/tools/Db";
import type { ChessGame } from "../chess";
import { logicalDateIn } from "../date";
import { jobHref } from "../jobHref";
import { chessPayload } from "./chessPayload";
import { digestDue } from "./digestDue";
import { digestPayload } from "./digestPayload";
import { inQuietHours } from "./inQuietHours";
import { isOverdue } from "./isOverdue";
import { entryTables } from "../onboarding/entryTables";
import { logicalDayStart } from "./logicalDayStart";
import { newChessGames } from "./newChessGames";
import { nudgePayload } from "./nudgePayload";
import { overduePayload, type OverdueItem } from "./overduePayload";
import { repeatDue } from "./repeatDue";
import { sendPush, type PushSub } from "./sendPush";
import type { PushPayload } from "./types";
import { wallClock } from "./wallClock";
import { wallHM } from "./wallHM";

type Kind = "overdue" | "digest" | "chess" | "nudge";

export interface TickResult {
  why?: "no devices" | "quiet";
  sent: { kind: Kind; key: string }[];
  errors: string[];
}

const must = <T>(r: { data: T | null; error: unknown }, what: string): T => {
  if (r.error || r.data == null) throw new Error(`couldn't read ${what}`);
  return r.data;
};

/**
 * One user's clients: `db` acts as them (RLS) for everything they could do themselves;
 * `svc` is the service role on their behalf, for push_log and the chess mark, which their
 * own session can only read. Every svc update names the user.
 */
export interface TickClients {
  userId: string;
  db: Db;
  svc: Db;
}

/**
 * One pass of push notifications for one user: what's due now, sent to every device of
 * theirs, and logged in push_log so it isn't sent again before it should be. In quiet hours
 * nothing is sent and nothing is marked, so whatever was due goes out on the first tick
 * after they end. A kind that fails is reported in `errors` and doesn't stop the others.
 * Without fetchChess (no chess.com username in their settings) chess is skipped. The nudge's
 * hour is onboarding.nudge_hour; null means no nudge.
 */
export async function runTick(
  { userId, db, svc }: TickClients, now: Date, fetchChess: ((now: Date) => Promise<ChessGame[]>) | null,
): Promise<TickResult> {
  const [cfgRes, settingsRes, subsRes] = await Promise.all([
    db.from("push_settings").select("*").eq("id", 1).single(),
    db.from("settings").select("timezone").eq("id", 1).single(),
    db.from("push_subscriptions").select("id, endpoint, p256dh, auth").is("deleted_at", null),
  ]);
  const cfg = must(cfgRes, "push_settings");
  const tz = must(settingsRes, "settings").timezone;
  const subs: PushSub[] = must(subsRes, "push_subscriptions");
  const out: TickResult = { sent: [], errors: [] };

  // With no device to send to, or chess switched off, forget the chess mark: the next
  // run that can notify starts from a fresh baseline instead of announcing the gap.
  const clearChess = async () => {
    if (cfg.chess_since != null) await svc.from("push_settings").update({ chess_since: null }).eq("user_id", userId);
  };
  if (!subs.length) {
    await clearChess();
    return { ...out, why: "no devices" };
  }
  const quiet = { start: cfg.quiet_start, end: cfg.quiet_end };
  const wall = wallClock(tz, now);
  if (inQuietHours(wallHM(wall), quiet)) return { ...out, why: "quiet" };

  const log = async (kind: Kind, keys: string[]) => {
    if (!keys.length) return;
    const r = await svc.from("push_log").insert(keys.map((item_key) => ({ user_id: userId, kind, item_key, sent_at: now.toISOString() })));
    if (r.error) throw new Error(`couldn't log ${kind}`);
    out.sent.push(...keys.map((key) => ({ kind, key })));
  };
  const send = async (p: PushPayload, ttl?: number) => (await sendPush(db, subs, p, ttl)).ok > 0;
  const attempt = async (kind: Kind, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      out.errors.push(`${kind}: ${String((e as Error).message ?? e).slice(0, 200)}`);
    }
  };

  if (cfg.overdue_on) await attempt("overdue", async () => {
    const today = logicalDateIn(tz, now);
    const rows = must(
      await db.from("reminders").select("id, body, due_date").is("deleted_at", null).is("done_at", null).lt("due_date", today),
      "reminders",
    ).filter((r) => isOverdue(r.due_date, today));
    if (!rows.length) return;
    const ids = rows.map((r) => r.id);
    const logged = must(
      await db.from("push_log").select("item_key, sent_at").eq("kind", "overdue").in("item_key", ids),
      "push_log",
    );
    const last = new Map<string, number>();
    for (const l of logged) last.set(l.item_key, Math.max(last.get(l.item_key) ?? 0, Date.parse(l.sent_at)));
    const due = rows.filter((r) => repeatDue(last.get(r.id) ?? null, now.getTime(), cfg.repeat_hours));
    if (!due.length) return;

    // An application's (or a to-apply item's) reminder opens that job's page.
    const dueIds = due.map((r) => r.id);
    const [apps, toApply] = await Promise.all([
      db.from("applications").select("id, reminder_id").in("reminder_id", dueIds).is("deleted_at", null),
      db.from("application_reminders").select("id, reminder_id").in("reminder_id", dueIds).is("deleted_at", null),
    ]);
    const href = new Map<string, string>();
    for (const t of toApply.data ?? []) if (t.reminder_id) href.set(t.reminder_id, jobHref({ kind: "reminder", id: t.id }));
    for (const a of apps.data ?? []) if (a.reminder_id) href.set(a.reminder_id, jobHref({ kind: "application", id: a.id }));
    const items: OverdueItem[] = due.map((r) => ({ id: r.id, label: r.body, due: r.due_date!, url: href.get(r.id) ?? "/tabs" }));
    if (await send(overduePayload(items), cfg.repeat_hours * 3600)) await log("overdue", dueIds);
  });

  if (cfg.digest_on) await attempt("digest", async () => {
    const recent = must(
      await db.from("push_log").select("item_key").eq("kind", "digest").gte("sent_at", new Date(now.getTime() - 3 * 86_400_000).toISOString()),
      "push_log",
    );
    const sentKeys = new Set(recent.map((r) => r.item_key));
    const key = digestDue(wall, cfg.digest_at, quiet, (k) => sentKeys.has(k));
    if (!key) return;
    const rows = must(await db.from("open_application_reminders").select("company, position"), "the to-apply list");
    const payload = digestPayload(rows.map((r) => ({ company: r.company ?? "", position: r.position ?? "" })));
    // Nothing to apply to: nothing is sent, but the day is done, so a posting added in the
    // next hour doesn't set it off late.
    if (!payload || (await send(payload))) await log("digest", [key]);
  });

  await attempt("nudge", async () => {
    const row = await db.from("onboarding").select("nudge_hour").maybeSingle();
    if (row.error) throw new Error("couldn't read onboarding");
    const hour = row.data?.nudge_hour;
    if (hour == null) return;
    const recent = must(
      await db.from("push_log").select("item_key").eq("kind", "nudge").gte("sent_at", new Date(now.getTime() - 3 * 86_400_000).toISOString()),
      "push_log",
    );
    const sentKeys = new Set(recent.map((r) => r.item_key));
    const key = digestDue(wall, `${String(hour).padStart(2, "0")}:00`, quiet, (k) => sentKeys.has(k));
    if (!key) return;
    const since = logicalDayStart(tz, now);
    const reads = await Promise.all(entryTables.map(async (t) => {
      const { count, error } = await db.from(t).select("id", { count: "exact", head: true }).is("deleted_at", null).gte("created_at", since);
      return { count, error };
    }));
    // Unlike the first-entry poll, one failed read is enough to hold off: it may hold the entry.
    const logged = reads.some((r) => !r.error && (r.count ?? 0) > 0);
    if (!logged && reads.some((r) => r.error)) throw new Error("couldn't read today's entries");
    // Something's logged: the day is done without a send, so a later entry deletion can't set it off.
    if (logged || (await send(nudgePayload(), 3 * 3600))) await log("nudge", [key]);
  });

  if (!fetchChess || !cfg.chess_on) await clearChess();
  else await attempt("chess", async () => {
    const { since, fresh } = newChessGames(await fetchChess(now), cfg.chess_since, Math.floor(now.getTime() / 1000));
    let mark = cfg.chess_since == null ? since : cfg.chess_since;
    if (fresh.length) {
      const logged = must(
        await db.from("push_log").select("item_key").eq("kind", "chess").in("item_key", fresh.map((g) => g.url)),
        "push_log",
      );
      const done = new Set(logged.map((l) => l.item_key));
      // Oldest first; a game that fails to send stops the mark there, so it's tried again.
      for (const g of fresh) {
        if (!done.has(g.url)) {
          if (!(await send(chessPayload(g), 24 * 3600))) break;
          await log("chess", [g.url]);
        }
        mark = g.end;
      }
    }
    if (mark !== cfg.chess_since) {
      const r = await svc.from("push_settings").update({ chess_since: mark }).eq("user_id", userId);
      if (r.error) throw new Error("couldn't save the chess mark");
    }
  });

  return out;
}
