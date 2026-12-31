import { addDays, fmtDay } from "@/lib/date";
import { appliedStatus, DEFAULT_STATUS_ROWS, statusOf } from "@/lib/applicationStatuses";
import { liveNames } from "@/lib/ownerLists";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import type { AppRow } from "./AppRow";
import { appFields } from "./appFields";
import { applicationDuplicateWarnings } from "./applicationDuplicateWarnings";
import { applicationView } from "./applicationView";
import { applyReminder } from "./applyReminder";
import { captureError } from "./captureError";
import { missingAppFields } from "./missingAppFields";
import { reminderFor } from "./reminderFor";
import { saveApplication } from "./saveApplication";

export const addApplication: ToolDef = {
  name: "add_application",
  display: "Application",
  definition: {
    name: "add_application",
    description:
      "A job application already sent, in the past tense: 'applied to City Hospital for the night nurse role today', 'just applied at Ramp'. Fill only what the owner said; code asks for the rest. " +
      "'Apply to X' (not yet applied) is plan_application. " +
      "Not for status changes on an existing application, and not for OAs or interviews.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "position", "applied_days_ago", "status", "confidence"],
      properties: {
        company: { type: "string" },
        position: { type: ["string", "null"], description: "Role as the owner wrote it. Null if not said." },
        applied_days_ago: { type: ["integer", "null"], description: "0 if the owner said today, 1 for yesterday, and so on. Null if they didn't say when." },
        status: { type: ["string", "null"], description: "Only if the owner said one. Null otherwise." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const role = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    const bad = captureError(company, role);
    if (bad) return { status: "invalid", detail: bad };
    const days = input.applied_days_ago;
    const statuses = ctx.statuses ?? DEFAULT_STATUS_ROWS;
    const resolved: Resolved = {
      company,
      // A role not named is asked for on the card (no profession is assumed); a status not named is Applied.
      position: role,
      // No day named means today; "yesterday", "3 days ago" etc. come through as applied_days_ago.
      applied_date: typeof days === "number" && Number.isInteger(days) && days >= 0 && days <= 365 ? addDays(ctx.today, -days) : ctx.today,
      // A status that isn't one of the owner's is asked for, from their list.
      status: typeof input.status === "string" && input.status.trim() ? statusOf(input.status, statuses) : appliedStatus(statuses),
      // Their name for Applied: only an application recorded as applied checks a "to apply" entry off.
      applied_status: appliedStatus(statuses),
    };
    // Applying to something on the "to apply" list checks that reminder off instead of adding a
    // second row. Looked up as soon as the position is known; used only if the status is Applied
    // (which may still be filled in on the missing-fields card).
    if (resolved.position) resolved.reminder_id = (await reminderFor(ctx.db, company, String(resolved.position)))?.id ?? null;
    const missing = missingAppFields(resolved, liveNames(statuses));
    if (missing.length) return { status: "missing", resolved, title: `Application: ${company}`, missing };
    const fields: [string, string][] = [["Company", company], ...appFields(resolved as unknown as AppRow)];
    if (resolved.reminder_id && resolved.status === resolved.applied_status) fields.push(["Reminder", "checked off"]);
    return { status: "ready", resolved, fields, warnings: await applicationDuplicateWarnings(ctx.db, company, String(resolved.position)) };
  },
  fill(r, values) {
    const out = { ...r };
    for (const k of ["position", "applied_date", "status"] as const) {
      if (out[k]) continue;
      const v = String(values[k] ?? "").trim();
      if (!v) return "Fill in role, date and status.";
      if (k === "applied_date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Date must be a date.";
      out[k] = v;
    }
    return captureError(String(out.company ?? ""), String(out.position)) ?? out;
  },
  async commit(r, db) {
    if (missingAppFields(r).some((m) => !m.optional)) return { status: "failed", detail: "Role, date and status are required." };
    const bad = captureError(String(r.company ?? ""), String(r.position));
    if (bad) return { status: "failed", detail: bad };
    // A card made before statuses were the owner's has no applied_status: Applied, as then.
    if (typeof r.reminder_id === "string" && r.status === (r.applied_status ?? "Applied")) {
      const done = await applyReminder(db, { id: r.reminder_id, date: r.applied_date }, "add_application");
      if (done?.status === "saved" && done.row) {
        const row = done.row;
        return { status: "saved", label: `Application: ${row.company}, ${row.position} (${row.status}, ${fmtDay(String(row.applied_date))})`, actionId: done.action_id ?? null, view: applicationView(row) };
      }
      // The reminder was closed meanwhile: fall through and record it normally.
    }
    const out = await saveApplication(db, {
      company: r.company, position: r.position, applied_date: r.applied_date, status: r.status,
    }, "add_application");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return { status: "saved", label: `Application: ${row.company}, ${row.position} (${row.status}, ${fmtDay(String(row.applied_date))})`, actionId: out.action_id ?? null, view: applicationView(row) };
  },
};
