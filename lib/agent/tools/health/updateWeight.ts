import { fmtDay } from "@/lib/date";
import type { ToolDef } from "../ToolDef";
import { num } from "../num";
import { replaceWeight } from "./replaceWeight";
import { weightView } from "./weightView";

/** Only reachable from a confirm card ("Update today's weight?"). */
export const updateWeight: ToolDef = {
  name: "update_weight",
  display: "Weight",
  async commit(r, db) {
    const out = await replaceWeight(db, { id: r.id, date: r.date, weight_lb: r.weight_lb, note: r.note }, "log_weight");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Weight ${num(out.row.weight_lb).toFixed(1)} lb, ${fmtDay(String(out.row.logical_date))}`, actionId: out.action_id ?? null, view: weightView(out.row) };
  },
};
