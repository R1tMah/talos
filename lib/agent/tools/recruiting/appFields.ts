import { fmtDay } from "@/lib/date";
import type { AppRow } from "./AppRow";

export const appFields = (a: Pick<AppRow, "position" | "applied_date" | "status">): [string, string][] => [
  ["Position", a.position], ["Applied", fmtDay(a.applied_date)], ["Status", a.status],
];
