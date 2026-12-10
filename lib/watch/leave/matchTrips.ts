import type { LeaveTrain } from "../types";

export interface ScheduledDeparture { trip: string; departs: string; headsign: string | null }

/**
 * Pairs each departure from the boarding stop with the same trip's arrival at the destination.
 * A trip with no arrival there (a short turn, or one that ends before it) can't get you there,
 * so it's left out. Keeps the first `limit`, in departure order.
 */
export function matchTrips(
  departures: ScheduledDeparture[], arrivals: Map<string, string>, live: Map<string, string>, limit: number,
): LeaveTrain[] {
  const seen = new Set<string>();
  const out: LeaveTrain[] = [];
  for (const d of [...departures].sort((a, b) => Date.parse(a.departs) - Date.parse(b.departs))) {
    const arrives = arrivals.get(d.trip);
    if (!arrives || seen.has(d.trip) || Date.parse(arrives) <= Date.parse(d.departs)) continue;
    seen.add(d.trip);
    out.push({ trip: d.trip, departs: d.departs, arrives, live: live.get(d.trip) ?? null, headsign: d.headsign });
    if (out.length === limit) break;
  }
  return out;
}
