import type { SavedView } from "../../SavedView";

export const applicationView = (row: Record<string, unknown>): SavedView => ({
  title: "Application saved", value: `${row.company} — ${row.position}`, detail: String(row.status), date: String(row.applied_date),
  ...(row.id != null ? { recordId: String(row.id) } : {}),
});
