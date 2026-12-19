/**
 * Where the page scrolls when the dashboard step's phone switch flips to a side: back where that
 * side was left, so a flip and a flip back lose nothing. A side not seen yet opens at its own top
 * (`sideTop`, the page offset just above the switch) when the page is scrolled past it, and stays
 * put above it, so the hero doesn't jump away.
 */
export function flipScrollTarget(remembered: number | undefined, now: number, sideTop: number): number {
  return remembered ?? Math.min(now, sideTop);
}
