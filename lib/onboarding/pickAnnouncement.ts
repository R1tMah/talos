/**
 * What the dashboard step's live region says after a tracker switch, naming the dashboard, since on
 * a phone the dashboard is the side out of sight. A grouped tracker's switch adds its place in the
 * group rather than a card of its own, so the wording doesn't promise a card.
 */
export function pickAnnouncement(label: string, on: boolean): string {
  return on ? `${label} added to your dashboard` : `${label} removed from your dashboard`;
}
