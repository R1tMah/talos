import { breakLines } from "./breakLines";
import type { ParItem } from "./paragraphItems";

/** The narrowest line width, in points (to 0.01pt), at which the paragraph takes at most `lines` lines. */
export function widthNeeded(items: ParItem[], lines: number): number {
  let lo = 0;
  let hi = items.reduce((w, it) => w + it.width, 0) + 1;
  while (hi - lo > 0.01) {
    const mid = (lo + hi) / 2;
    if (breakLines(items, mid).widths.length <= lines) hi = mid;
    else lo = mid;
  }
  return hi;
}
