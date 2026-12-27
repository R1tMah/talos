/**
 * Which Timeline weeks show their records. The newest few are open, since that's what a
 * person checks most; older weeks show only their header (dates, average, days) until opened,
 * so a long history skims quickly. `overrides` holds what the person opened or closed, and
 * any week History navigated to, which is always set open.
 */
export function weightOpenWeeks(weeks: string[], overrides: Record<string, boolean>, newest = 4): Set<string> {
  const open = new Set([...weeks].sort().reverse().slice(0, newest));
  for (const [week, isOpen] of Object.entries(overrides)) {
    if (isOpen) open.add(week);
    else open.delete(week);
  }
  return open;
}
