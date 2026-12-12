import type { WatchKind } from "./types";

/**
 * The kinds the Watch + picker offers, in its order. Beta: Google Calendar is the owner's
 * alone; job postings only while the Applications tab is in use; the MBTA last, since it's
 * only any use in Boston. Unknowns (owner or archived tabs not read yet) count as "no".
 */
export function addableKinds(who: { owner: boolean; applicationsArchived: boolean }): WatchKind[] {
  return [
    "espn_team", "espn_news", "headlines",
    ...(who.applicationsArchived ? [] : (["jobs"] as const)),
    "weather", "newsletter",
    ...(who.owner ? (["calendar"] as const) : []),
    "transit",
  ];
}
