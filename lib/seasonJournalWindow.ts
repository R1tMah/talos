/**
 * The days a season's journal entries are read from: its saved dates, inclusive. Unlike
 * `seasonSpan`, nothing is guessed from the season's updates. A missing date is reported so the
 * screen can ask for it, except the current season's open end, which runs through today.
 */
export function seasonJournalWindow(
  season: { startsOn: string | null; endsOn: string | null },
  current: boolean,
  today: string,
): { from: string; through: string } | { missing: "start" | "end" | "both" } {
  const through = season.endsOn ?? (current ? today : null);
  if (season.startsOn && through) return { from: season.startsOn, through };
  return { missing: season.startsOn ? "end" : season.endsOn ? "start" : "both" };
}
