// The tick runs every 15 minutes and pg_net's start drifts by seconds, so a send that lands
// a moment after the hour would otherwise make the repeat wait for the next tick.
const SLACK_MS = 2 * 60_000;

/** Whether an overdue item should be sent now: never sent, or the last send was `hours` ago. */
export function repeatDue(lastSent: number | null, now: number, hours: number): boolean {
  return lastSent == null || now - lastSent >= hours * 3_600_000 - SLACK_MS;
}
