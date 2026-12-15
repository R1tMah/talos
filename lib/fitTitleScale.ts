/**
 * Scale factor in (0, 1] so an unbreakable card title (like "RECOMMENDATIONS") shrinks
 * to fit instead of overflowing or breaking mid-word. Leaves normal titles untouched (1).
 */
export function fitTitleScale(availableWidth: number, scrollWidth: number, minScale = 0.68): number {
  if (availableWidth <= 0 || scrollWidth <= availableWidth) return 1;
  const raw = (availableWidth - 1.5) / scrollWidth;
  return Math.max(minScale, Math.floor(raw * 100) / 100);
}
