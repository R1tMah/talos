// No "use client": pure, so it's unit tested.

import { fmtMinutes } from "./fmtMinutes";
import type { PrepEntry } from "./PrepEntry";

/** "30 min · 1 piece", "2 h", "3" (an amount with no unit), or "" when the entry has neither. */
export function prepEntryAmount(e: Pick<PrepEntry, "durationMinutes" | "quantity" | "unit">) {
  const parts: string[] = [];
  if (e.durationMinutes != null) parts.push(fmtMinutes(e.durationMinutes));
  if (e.quantity != null) parts.push(e.unit ? `${e.quantity} ${e.unit}` : String(e.quantity));
  return parts.join(" · ");
}
