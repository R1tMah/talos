import type { ReactNode } from "react";
import { countLabel } from "./countLabel";
import type { KeyedRow } from "./homeCards";

/** What a group card says after its big number: the row's own unit, then its label as read after the value ("5 interviews, all time"). */
export function groupHeadUnit(row: KeyedRow<ReactNode>): string | undefined {
  return [row.unit, countLabel(row.label, row.value)].filter(Boolean).join(" ") || undefined;
}
