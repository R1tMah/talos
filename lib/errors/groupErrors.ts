export interface AppErrorRow {
  id: string;
  at: string;
  user_id: string | null;
  source: string;
  route: string | null;
  message: string;
  stack: string | null;
  digest: string | null;
  user_agent: string | null;
  fingerprint: string;
}

export interface ErrorGroup {
  fingerprint: string;
  /** The newest occurrence, whose message, stack and route the group shows. */
  latest: AppErrorRow;
  count: number;
  /** Distinct user ids, newest first. Signed-out and cron errors with no user aren't in it. */
  users: string[];
  /** Occurrences with no user. */
  anonymous: number;
  routes: string[];
  sources: string[];
  firstSeen: string;
  lastSeen: string;
}

/** Folds error rows into one group per fingerprint, the most recently seen group first. */
export function groupErrors(rows: AppErrorRow[]): ErrorGroup[] {
  const byNewest = [...rows].sort((a, b) => b.at.localeCompare(a.at));
  const groups = new Map<string, ErrorGroup>();
  for (const r of byNewest) {
    let g = groups.get(r.fingerprint);
    if (!g) {
      g = { fingerprint: r.fingerprint, latest: r, count: 0, users: [], anonymous: 0, routes: [], sources: [], firstSeen: r.at, lastSeen: r.at };
      groups.set(r.fingerprint, g);
    }
    g.count++;
    g.firstSeen = r.at;
    if (r.user_id == null) g.anonymous++;
    else if (!g.users.includes(r.user_id)) g.users.push(r.user_id);
    if (r.route && !g.routes.includes(r.route)) g.routes.push(r.route);
    if (!g.sources.includes(r.source)) g.sources.push(r.source);
  }
  return [...groups.values()];
}
