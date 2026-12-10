/** "≈ 18 min ride" between two ISO times. */
export function rideText(departs: string, arrives: string): string {
  return `≈ ${Math.round((Date.parse(arrives) - Date.parse(departs)) / 60_000)} min ride`;
}
