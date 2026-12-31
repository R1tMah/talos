import { fmtDay } from "@/lib/date";
import type { SavedView } from "../../SavedView";
import { num } from "../num";

export const weightView = (row: Record<string, unknown>): SavedView => ({
  title: "Weight saved", value: `${num(row.weight_lb).toFixed(1)} lb`, detail: fmtDay(String(row.logical_date)), date: String(row.logical_date),
});
