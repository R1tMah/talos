// The Watch refresh job: fetch each source that's due and store what came back.
// Runs server-side with the service-role client (see app/api/watch/refresh).
//
// A failed fetch keeps the last good snapshot and records the error, so the tab shows
// stale data with a link to the original instead of going blank.

import { FLAGS } from "@/lib/flags";
import { OWNER_ID } from "@/lib/ownerId";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { fetchCalendar } from "@/lib/google/calendar";
import { fetchHeadlines, fetchListings, fetchNews, fetchNewsletter, fetchTeam, fetchWeather, matchListings, type JobsFetch, type Listing } from "./adapters";
import { fetchKey } from "./fetchKey";
import { refreshGrouped, type Outcome } from "./refreshGrouped";
import type { CalendarConfig, HeadlinesConfig, JobsConfig, JobsSnap, NewsConfig, NewsletterConfig, NewsletterSnap, NewsSnap, TeamConfig, WatchKind, WeatherConfig, WeatherSnap } from "./types";
import { fallbackLink } from "./types";
import { featureOn } from "@/lib/features/featureOn";
import { withoutDisabled } from "@/lib/access/withoutDisabled";
import { withoutWatchOff } from "./withoutWatchOff";

type Admin = SupabaseClient<Database>;
type Source = Database["public"]["Tables"]["watch_sources"]["Row"];

// Everything but transit, which is fetched live while its card is open.
const SCHEDULED: ReadonlySet<WatchKind> = new Set(["espn_team", "espn_news", "headlines", "jobs", "weather", "newsletter", "calendar"]);
const SLACK_MS = 2 * 60_000; // cron ticks drift; don't skip a source for being a minute early
const CLOSED_KEPT_DAYS = 30;

export interface RefreshResult { id: string; title: string; ok: boolean; error?: string }

/** Whether a kind is fetched by the job (transit isn't: it's live while open). */
export const isScheduled = (kind: unknown): kind is WatchKind => typeof kind === "string" && SCHEDULED.has(kind as WatchKind);

/**
 * `db` is the service key: sources of every user, unless `userId` narrows it to one. Each
 * source is fetched and stored on its own, its items under its own user, so one user's
 * broken source never holds up another's. A disabled account's sources are skipped, and so,
 * on the scheduled run, are the sources of a user who turned Watch off (kept, just not fetched).
 */
export async function refreshWatch(db: Admin, opts: { ids?: string[]; kind?: WatchKind; force?: boolean; userId?: string } = {}): Promise<RefreshResult[]> {
  if (!FLAGS.betaWatch && opts.userId !== undefined && opts.userId !== OWNER_ID) return [];
  const scope = FLAGS.betaWatch ? opts.userId : OWNER_ID;
  let q = db.from("watch_sources").select("*");
  q = opts.ids ? q.in("id", opts.ids) : q.eq("enabled", true);
  if (scope) q = q.eq("user_id", scope);
  if (opts.kind) q = q.eq("kind", opts.kind);
  const { data: sources, error } = await q;
  if (error) throw error;
  const users = await withoutDisabled(db, [...new Set(sources.map((s) => s.user_id))]);
  // The job skips whoever turned Watch off; their own Refresh button still works.
  const live = new Set(opts.userId ? users : await withoutWatchOff(db, users));

  const now = Date.now();
  const due = sources.filter(
    (s) => live.has(s.user_id) && SCHEDULED.has(s.kind as WatchKind) &&
      (opts.force || !s.tried_at || now - Date.parse(s.tried_at) >= s.every_minutes * 60_000 - SLACK_MS),
  );
  // Each distinct outside call is made once, and its answer written to each row that asked for it.
  const outcomes = await refreshGrouped(due, {
    key: (s) => fetchKey(s.kind as WatchKind, s.config as Record<string, unknown>),
    fetch: (s) => fetchShared(db, s),
    finish: (s, shared) => finish(db, s, shared),
  });
  return Promise.all(outcomes.map((o) => store(db, o)));
}

/** Writes one row's result, or its error, to that row alone. */
async function store(db: Admin, o: Outcome<Source>): Promise<RefreshResult> {
  const s = o.source;
  const triedAt = new Date().toISOString();
  try {
    if (!o.ok) throw o.error;
    const { error } = await db.from("watch_sources")
      .update({ data: o.result as Json, fetched_at: triedAt, tried_at: triedAt, error: null }).eq("id", s.id);
    if (error) throw error;
    return { id: s.id, title: s.title, ok: true };
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await db.from("watch_sources").update({ tried_at: triedAt, error: message }).eq("id", s.id);
    return { id: s.id, title: s.title, ok: false, error: message };
  }
}

/** The outside call, made for the first row of its key; nothing in it is any one row's own. */
async function fetchShared(db: Admin, s: Source): Promise<unknown> {
  const c = s.config as Record<string, unknown>;
  switch (s.kind as WatchKind) {
    case "espn_team": return fetchTeam(c as unknown as TeamConfig);
    case "espn_news": return fetchNews(c as unknown as NewsConfig);
    case "headlines": return fetchHeadlines(c as unknown as HeadlinesConfig);
    case "weather": return fetchWeather(c as unknown as WeatherConfig);
    case "jobs": return fetchListings();
    case "newsletter": return fetchNewsletter(c as unknown as NewsletterConfig, s.title);
    // The source's own user's Google, and only while their switch is on. Never shared (fetchKey).
    case "calendar":
      if (!(await featureOn(db, s.user_id, "google"))) throw new Error("Google is switched off for this account. Turn it on in Settings.");
      return fetchCalendar({ admin: db, userId: s.user_id }, c as unknown as CalendarConfig);
    default: throw new Error(`${s.kind} isn't fetched on a schedule`);
  }
}

/** One row's result from the shared answer, with the row's own display fields put back. */
async function finish(db: Admin, s: Source, shared: unknown): Promise<unknown> {
  const c = s.config as Record<string, unknown>;
  switch (s.kind as WatchKind) {
    case "weather": return { ...(shared as WeatherSnap), place: (c as unknown as WeatherConfig).place };
    case "newsletter": return { ...(shared as NewsletterSnap), name: s.title };
    // The same feeds in another order are the same fetch, but the link is this row's first feed.
    case "headlines": return { ...(shared as NewsSnap), link: fallbackLink("headlines", c) };
    case "jobs": return storeJobs(db, s, matchListings(shared as Listing[], c as unknown as JobsConfig));
    default: return shared;
  }
}

/**
 * Jobs keep one row per posting so the tab can tell what's new since the owner last
 * looked. New matches are inserted (first_seen = now; on the very first fetch, the
 * posting date, so the backlog doesn't all read as new). Postings that left the list
 * or were marked inactive get closed_at. Ones that are still open but no longer match
 * the filters are removed, since they were filtered out, not closed.
 */
async function storeJobs(db: Admin, s: Source, { open, matched }: JobsFetch): Promise<JobsSnap> {
  const firstRun = !s.fetched_at;
  const now = new Date().toISOString();

  const known = new Map<string, string | null>(); // key -> closed_at
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("watch_items").select("key, closed_at").eq("source_id", s.id).range(from, from + 999);
    if (error) throw error;
    for (const r of data) known.set(r.key, r.closed_at);
    if (data.length < 1000) break;
  }

  const inserts = [...matched].filter((k) => !known.has(k)).map((k) => {
    const job = open.get(k)!;
    return { user_id: s.user_id, source_id: s.id, key: k, data: job as unknown as Json, first_seen: firstRun ? job.posted : now };
  });
  const reopened = [...matched].filter((k) => known.has(k) && known.get(k) !== null);
  const closed = [...known].filter(([k, at]) => at === null && !open.has(k)).map(([k]) => k);
  const unmatched = [...known.keys()].filter((k) => open.has(k) && !matched.has(k));

  for (let i = 0; i < inserts.length; i += 500) {
    const { error } = await db.from("watch_items").insert(inserts.slice(i, i + 500));
    if (error) throw error;
  }
  const inChunks = async (keys: string[], fn: (chunk: string[]) => PromiseLike<{ error: unknown }>) => {
    for (let i = 0; i < keys.length; i += 200) {
      const { error } = await fn(keys.slice(i, i + 200));
      if (error) throw error;
    }
  };
  await inChunks(reopened, (k) => db.from("watch_items").update({ closed_at: null }).eq("source_id", s.id).in("key", k));
  await inChunks(closed, (k) => db.from("watch_items").update({ closed_at: now }).eq("source_id", s.id).in("key", k));
  await inChunks(unmatched, (k) => db.from("watch_items").delete().eq("source_id", s.id).in("key", k));
  const cutoff = new Date(Date.now() - CLOSED_KEPT_DAYS * 86_400_000).toISOString();
  await db.from("watch_items").delete().eq("source_id", s.id).lt("closed_at", cutoff);

  return { matched: matched.size, active: open.size, link: fallbackLink("jobs", {}) };
}
