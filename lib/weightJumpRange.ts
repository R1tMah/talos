/** The dates Go to date accepts: the first and last weigh-in. Null with no weigh-ins. */
export function weightJumpRange(entries: { date: string }[]): { min: string; max: string } | null {
  if (!entries.length) return null;
  let min = entries[0].date;
  let max = min;
  for (const { date } of entries) {
    if (date < min) min = date;
    if (date > max) max = date;
  }
  return { min, max };
}
