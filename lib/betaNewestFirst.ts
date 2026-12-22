/** Newest day first, and within a day the latest recorded first. */
export const betaNewestFirst = (a: { date: string; at: string }, b: { date: string; at: string }) =>
  b.date.localeCompare(a.date) || b.at.localeCompare(a.at);
