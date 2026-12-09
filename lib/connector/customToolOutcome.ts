import type { ToolOutcome } from "./types";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strOrNull = (v: unknown) => (typeof v === "string" ? v : v == null ? null : undefined);

/**
 * A custom tool's jsonb result as a ToolOutcome, or null when it isn't one. A saved receipt
 * keeps the fields recordSourceText and undo_last rely on (action_id above all), so a body
 * that drops them is caught here rather than passed on as a receipt that can't be undone.
 */
export function customToolOutcome(v: unknown): ToolOutcome | null {
  if (!isObj(v)) return null;
  switch (v.status) {
    case "saved": {
      const r = v.receipt;
      if (!isObj(r) || typeof r.summary !== "string" || typeof r.table !== "string" || r.row_id == null) return null;
      const logical = strOrNull(r.logical_date);
      const action = strOrNull(r.action_id);
      if (logical === undefined || action === undefined) return null;
      return { status: "saved", receipt: { ...r, summary: r.summary, table: r.table, row_id: String(r.row_id), logical_date: logical, action_id: action } };
    }
    case "ok":
      return isObj(v.data) ? { status: "ok", data: v.data } : null;
    case "refused":
      if (typeof v.reason !== "string") return null;
      return typeof v.code === "string" ? { status: "refused", reason: v.reason, code: v.code } : { status: "refused", reason: v.reason };
    case "needs_input": {
      if (typeof v.question !== "string") return null;
      if (v.options == null) return { status: "needs_input", question: v.question };
      if (!Array.isArray(v.options) || !v.options.every((o) => typeof o === "string")) return null;
      return { status: "needs_input", question: v.question, options: v.options };
    }
    default:
      return null;
  }
}
