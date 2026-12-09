// Reading chess.com's public API on the server: shared by /api/chess (the tab's recent
// months) and /api/chess/export (every month, one request per month).

import type { ApiGame } from "./chess";

export const API = "https://api.chess.com/pub/player";
const TIMEOUT_MS = 10_000;
export const FRESH_MS = 60_000; // chess.com updates within minutes; a refresh every minute is plenty

// chess.com asks API clients to identify themselves.
const HEADERS = { "User-Agent": "TALOS personal tracker", Accept: "application/json" };

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`chess.com returned ${status}`);
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new HttpError(res.status);
  return res.json() as Promise<T>;
}

export type Archive = { games: ApiGame[] };

/** /stats, by "chess_rapid", "chess_daily" and so on. */
export type ApiStats = Partial<Record<string, { last?: { rating: number }; best?: { rating: number }; record?: { win: number; loss: number; draw: number } }>>;

/**
 * A month's games. A month with no games is a 404 (or an empty list): no games. Any other
 * failure (rate limit, 5xx, timeout) is tried once more, then fails, so a month that's
 * merely unreachable is never shown, or cached, as a month without games.
 */
async function getArchive(url: string): Promise<Archive> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await getJson<Archive>(url);
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) return { games: [] };
      if (attempt >= 1) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

/** "2026/11" for this month (UTC, like chess.com's archives) and `back` months before. */
export function monthPath(back: number, now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Archives by month URL, shared across requests and with requests in flight, so stepping
// back a week (one more month) fetches one archive, not all of them again, and an export
// re-reads finished months from here. This month and last change as games finish and keep
// the minute; older months are finished.
const OLD_MONTH_MS = 6 * 3_600_000;
export type ArchiveEntry = { at: number; ttl: number; p: Promise<Archive> };
const archives = new Map<string, ArchiveEntry>();

/** A month's archive ("2026/11"), from the cache unless it's stale, or `force` and live. */
export function archive(user: string, path: string, now: Date, force: boolean): ArchiveEntry {
  const url = `${API}/${user}/games/${path}`;
  const live = path === monthPath(0, now) || path === monthPath(1, now);
  const ttl = live ? FRESH_MS : OLD_MONTH_MS;
  const hit = archives.get(url);
  // Refresh refetches the live months; finished months come from their cache.
  if (hit && Date.now() - hit.at < hit.ttl && !(force && live)) return hit;
  const entry = { at: Date.now(), ttl, p: getArchive(url) };
  archives.set(url, entry);
  entry.p.catch(() => archives.get(url) === entry && archives.delete(url));
  return entry;
}
