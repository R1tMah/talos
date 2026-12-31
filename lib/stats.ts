export interface WeekRow {
  id: string;
  week: string;
  avg: number;
  days: number;
  partial: boolean;
}

export function countBy<T>(xs: T[], key: (x: T) => string) {
  const out: Record<string, number> = {};
  for (const x of xs) out[key(x)] = (out[key(x)] ?? 0) + 1;
  return out;
}
