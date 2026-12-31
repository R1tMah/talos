import type { ToolDef } from "../ToolDef";
import { writeApplicationUpdate } from "./writeApplicationUpdate";

/** Only reachable from update_application's confirm card. */
export const applyApplicationUpdate: ToolDef = {
  name: "apply_application_update",
  display: "Application update",
  async commit(r, db) {
    const out = await writeApplicationUpdate(db, {
      id: r.id, company: r.company, position: r.position, applied_date: r.applied_date, status: r.status, resume_name: r.resume_name,
    }, "update_application");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return {
      status: "saved", label: `${out.row.company} application: ${out.row.status}`, actionId: out.action_id ?? null,
      view: { title: "Application updated", value: `${out.row.company} — ${out.row.position}`, detail: `Status: ${out.row.status}`, ...(out.row.id != null ? { recordId: String(out.row.id) } : {}) },
    };
  },
};
