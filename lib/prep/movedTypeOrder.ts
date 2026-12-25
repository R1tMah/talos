// No "use client": pure, so it's unit tested.

import type { PrepActivityType } from "./PrepEntry";

/**
 * The whole list's ids (archived included, as reorder_prep_activity_types needs) after moving
 * one shown activity up or down past its shown neighbour. Archived ones keep their places, so a
 * move never jumps over something hidden. Null when it can't move that way.
 */
export function movedTypeOrder(types: readonly PrepActivityType[], id: string, dir: -1 | 1): string[] | null {
  const all = [...types].sort((a, b) => a.position - b.position);
  const shown = all.filter((t) => !t.archived);
  const i = shown.findIndex((t) => t.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= shown.length) return null;
  [shown[i], shown[j]] = [shown[j], shown[i]];
  let k = 0;
  return all.map((t) => (t.archived ? t.id : shown[k++].id));
}
