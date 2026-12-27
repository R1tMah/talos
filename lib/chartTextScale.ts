/**
 * How much larger than 10px the weight chart draws its labels: the page's root font size over
 * the 16px default, so Settings' text size and browser text zoom reach the SVG like the rest of
 * the page. Never below 1, so the labels never shrink under 10px.
 */
export function chartTextScale(rootFontPx: number) {
  return Number.isFinite(rootFontPx) && rootFontPx > 16 ? rootFontPx / 16 : 1;
}
