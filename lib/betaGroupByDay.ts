export interface BetaDay<T> {
  date: string;
  /** Every item in the day has an approximate date. */
  approx: boolean;
  items: T[];
}

/** Consecutive items with the same date, in the order given. */
export function betaGroupByDay<T extends { date: string; approx: boolean }>(items: T[]): BetaDay<T>[] {
  const days: BetaDay<T>[] = [];
  for (const item of items) {
    const last = days[days.length - 1];
    if (last?.date === item.date) {
      last.items.push(item);
      last.approx &&= item.approx;
    } else {
      days.push({ date: item.date, approx: item.approx, items: [item] });
    }
  }
  return days;
}
