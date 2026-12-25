/**
 * Where a row dragged `dy` pixels lands in a vertical list, and how far each row moves to show it:
 * the dragged row follows the pointer, and the rows it passes slide one slot the other way.
 * `rows` are the rows' boxes as they stood when the drag began, so the answer doesn't drift as
 * the rows themselves move; `gap` is the list's row gap. The dragged row stays within the list.
 */
export function listDragOffsets(rows: { top: number; height: number }[], from: number, dy: number, gap = 0) {
  const dragged = rows[from];
  if (!dragged) return { to: from, offsets: rows.map(() => 0) };
  const last = rows[rows.length - 1];
  dy = Math.min(Math.max(dy, rows[0].top - dragged.top), last.top + last.height - dragged.top - dragged.height);
  // A row gives way once the dragged row's leading edge passes its middle: half a row of travel.
  const mid = (i: number) => rows[i].top + rows[i].height / 2;
  let to = from;
  rows.forEach((_, i) => {
    if (i > from && mid(i) < dragged.top + dragged.height + dy) to++;
    if (i < from && mid(i) > dragged.top + dy) to--;
  });
  const slot = dragged.height + gap;
  const offsets = rows.map((_, i) => {
    if (i === from) return dy;
    if (from < i && i <= to) return -slot;
    if (to <= i && i < from) return slot;
    return 0;
  });
  return { to, offsets };
}
