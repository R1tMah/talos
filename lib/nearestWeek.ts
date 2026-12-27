import { daysBetween } from "./date";

/**
 * The week to show for `week`: itself when it has weigh-ins, otherwise the closest week that
 * does. On a tie the later week wins. Never a week outside `weeks`, so nothing is invented.
 */
export function nearestWeek(week: string, weeks: string[]): string | null {
  let best: string | null = null;
  let bestGap = Infinity;
  for (const w of weeks) {
    const gap = Math.abs(daysBetween(week, w));
    if (gap < bestGap || (gap === bestGap && best !== null && w > best)) {
      best = w;
      bestGap = gap;
    }
  }
  return best;
}
