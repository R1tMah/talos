/**
 * The chess.com archive months ("2026/12") that can hold a game ended at or after `since`,
 * in the order given. chess.com files a game under its UTC end month, so the cutoff
 * month is taken in UTC too.
 */
export function monthsSince(months: string[], since: Date): string[] {
  const first = `${since.getUTCFullYear()}/${String(since.getUTCMonth() + 1).padStart(2, "0")}`;
  return months.filter((m) => m >= first);
}
