import { fmtDay } from "@/lib/date";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { appsFor } from "./appsFor";
import { captureError } from "./captureError";
import { saveApplicationReminder } from "./saveApplicationReminder";
import { toApplyDuplicateWarnings } from "./toApplyDuplicateWarnings";

export const planApplication: ToolDef = {
  name: "plan_application",
  display: "To apply",
  definition: {
    name: "plan_application",
    description:
      "A job the owner wants to apply to but hasn't yet: 'apply to Ramp for the analyst role', 'need to apply to Lincoln High for the teaching job', " +
      "'remind me to apply to Figma', 'saw a posting for a pharmacist at Walgreens, apply later'. Not add_reminder. Not for applications already sent ('applied to', that's add_application).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "position", "confidence"],
      properties: {
        company: { type: "string" },
        position: { type: ["string", "null"], description: "Role as the owner wrote it. Null if not said." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const position = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    const bad = captureError(company, position);
    if (bad) return { status: "invalid", detail: bad };
    const resolved: Resolved = { company, position, date: ctx.today };
    // A role not named is asked for: no profession is assumed.
    if (!position) return { status: "missing", resolved, title: `Reminder: apply to ${company}`, missing: [{ name: "position", label: "Role", type: "text" }] };
    // Applying to the same role again is normal, so a past application is a field, not a warning.
    const applied = (await appsFor(ctx.db, company)).filter((a) => a.position.toLowerCase() === position.toLowerCase());
    const fields: [string, string][] = [["Apply to", company], ["Role", position]];
    if (applied.length) fields.push(["Last applied", fmtDay(applied[0].applied_date)]);
    return { status: "ready", resolved, fields, warnings: await toApplyDuplicateWarnings(ctx.db, company, position) };
  },
  fill(r, values) {
    const v = String(values.position ?? "").trim();
    if (!v) return "Role is required.";
    return captureError(String(r.company ?? ""), v) ?? { ...r, position: v };
  },
  async commit(r, db) {
    const bad = captureError(String(r.company ?? ""), String(r.position ?? ""));
    if (bad) return { status: "failed", detail: bad };
    const out = await saveApplicationReminder(db, { company: r.company, position: r.position, date: r.date }, "plan_application");
    if (out?.status === "conflict") return { status: "failed", detail: `${r.company} ${r.position} is already on your list.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `To apply: ${out.row.company}, ${out.row.position}`, actionId: out.action_id ?? null };
  },
};
