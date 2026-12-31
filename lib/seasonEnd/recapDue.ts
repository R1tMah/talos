import { seasonEnded } from "./seasonEnded";

/**
 * Whether the end-of-season recap should open on its own: the current season (the newest) has
 * ended, and its recap hasn't been seen for that end date. `seenEndDates` are the end dates this
 * season's recap was seen for, so a moved end date starts over. Past seasons never open on their own.
 */
export function recapDue(current: { endsOn: string | null } | null, seenEndDates: readonly string[], today: string): boolean {
  if (!current?.endsOn || !seasonEnded(current.endsOn, today)) return false;
  return !seenEndDates.includes(current.endsOn);
}
