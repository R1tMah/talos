/** Shortest the card's pages can be dragged to, in px: about two events. */
export const MIN_CAP = 96;

/**
 * Where a drag of the calendar's resize handle leaves its height cap. Dragging to the
 * tallest page's full height, or past it, removes the cap (null): the card then fits its
 * content, so new events still show instead of hiding under a cap that once fit them all.
 */
export function calendarCap(dragged: number, tallest: number): number | null {
  if (!Number.isFinite(dragged)) return null;
  const cap = Math.max(MIN_CAP, Math.round(dragged));
  return cap >= tallest ? null : cap;
}

/** A cap read back from localStorage: a stored number at or above MIN_CAP, or no cap. */
export function storedCap(raw: string | null): number | null {
  const n = raw == null ? NaN : Number(raw);
  return Number.isFinite(n) && n >= MIN_CAP ? Math.round(n) : null;
}
