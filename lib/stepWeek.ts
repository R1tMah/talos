/**
 * The week a key moves the chart's selection to, or undefined for a key it ignores.
 * `weeks` is oldest first; `current` null means nothing is selected and the latest week
 * shows, so Left goes to the week before it and Right picks the latest itself.
 */
export function stepWeek(weeks: string[], current: string | null, key: string): string | undefined {
  if (!weeks.length) return undefined;
  const last = weeks.length - 1;
  const at = current === null ? last : weeks.indexOf(current);
  const i = at < 0 ? last : at;
  switch (key) {
    case "ArrowLeft": return weeks[Math.max(0, current === null ? last - 1 : i - 1)];
    case "ArrowRight": return weeks[Math.min(last, current === null ? last : i + 1)];
    case "Home": return weeks[0];
    case "End": return weeks[last];
    default: return undefined;
  }
}
