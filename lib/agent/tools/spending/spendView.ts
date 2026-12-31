import type { SavedView } from "../../SavedView";
import { num } from "../num";

export const spendView = (row: Record<string, unknown>): SavedView => ({
  title: "Spending saved", value: `$${num(row.amount).toFixed(2)} · ${String(row.what)}`, detail: String(row.category),
});
