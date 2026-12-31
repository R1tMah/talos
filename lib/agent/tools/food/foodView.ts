import { fmtDay } from "@/lib/date";
import type { SavedView } from "../../SavedView";

export const foodView = (row: Record<string, unknown>, date: unknown, macros: string): SavedView => ({
  title: "Food saved", value: String(row.description), detail: `${macros} · ${fmtDay(String(row.logical_date ?? date))}`, date: String(row.logical_date ?? date),
});
