/** "450 left" toward a target, or "120 over" past it. Numbers only, no judgment. */
export function remainingText(total: number, target: number, fmt: (n: number) => string, unit = "") {
  const diff = Math.round((target - total) * 10) / 10;
  return diff >= 0 ? `${fmt(diff)}${unit} left` : `${fmt(-diff)}${unit} over`;
}
