import type { WatchKind } from "./types";

/**
 * What decides a source's outside call: sources with the same key get the same answer, so
 * the refresh fetches it once for all of them. What only changes how a row shows it (a
 * weather place's name, a newsletter's title) is left out and put back per row. Null means
 * never shared: a calendar is its own user's Google data.
 */
export function fetchKey(kind: WatchKind, config: Record<string, unknown>): string | null {
  const c = config as Record<string, unknown> & { players?: string[]; feeds?: string[] };
  const parts = (() => {
    switch (kind) {
      case "espn_team": return [c.sport, c.league, String(c.team ?? "").toLowerCase(), [...(c.players ?? [])].sort()];
      case "espn_news": return [c.sport, c.league, c.limit];
      case "headlines": return [Boolean(c.hn), c.limit, [...(c.feeds ?? [])].sort()];
      case "weather": return [c.lat, c.lon, c.timezone];
      case "newsletter": return [c.url, Boolean(c.markets)];
      // One download of the whole list; each source's filters are applied per row.
      case "jobs": return [];
      default: return null;
    }
  })();
  return parts ? JSON.stringify([kind, ...parts]) : null;
}
