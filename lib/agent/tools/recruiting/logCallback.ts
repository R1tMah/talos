import { fmtDay } from "@/lib/date";
import type { Commit } from "../Commit";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { verbatim } from "../verbatim";
import { missingAppFields } from "./missingAppFields";
import { saveCallback } from "./saveCallback";

export const logCallback: ToolDef = {
  name: "log_callback",
  display: "Callback",
  definition: {
    name: "log_callback",
    description:
      "An OA, interview or recruiter call with a company, e.g. 'TikTok OA 508/600', 'Stripe onsite went okay'. " +
      "Any reflection on how it went is the debrief: copy it exactly, never rewrite, shorten or soften it. " +
      "Not for application status changes ('Roblox rejected').",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "kind", "score", "outcome", "debrief", "days_ago", "confidence"],
      properties: {
        company: { type: "string" },
        kind: { type: "string", enum: ["OA", "Interview", "Recruiter"], description: "OA = online assessment (CodeSignal, HackerRank). Recruiter = recruiter call." },
        score: { anyOf: [{ type: "string" }, { type: "null" }], description: "Score exactly as written, e.g. '508/600'. Null if none." },
        outcome: { anyOf: [{ type: "string" }, { type: "null" }], description: "Only if the owner states one (e.g. 'rejected', 'moved on'). Null otherwise." },
        debrief: { anyOf: [{ type: "string" }, { type: "null" }], description: "The owner's own words about how it went, copied exactly. Null if none." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const kind = ["OA", "Interview", "Recruiter"].includes(String(input.kind)) ? String(input.kind) : "Interview";
    // The debrief is the owner's own words: the model's span if it's verbatim, else the
    // whole message, so nothing they wrote is ever reworded or lost.
    const debrief = input.debrief == null ? null : (verbatim(input.debrief, ctx.text) ?? ctx.text);
    const outcome = typeof input.outcome === "string" && input.outcome.trim() ? input.outcome.trim() : null;
    const date = dateFor(input, ctx.today);
    const resolved: Resolved = { date, company, kind, score: verbatim(input.score, ctx.text), outcome, debrief };
    const fields: [string, string][] = [["Company", company], ["Type", kind], ["Date", fmtDay(date)]];
    if (resolved.score) fields.push(["Score", String(resolved.score)]);
    if (outcome) fields.push(["Outcome", outcome]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await saveCallback(db, {
      date: r.date, company: r.company, kind: r.kind, score: r.score, outcome: r.outcome, debrief: r.debrief,
    }, "log_callback");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const saved: Commit = {
      status: "saved",
      label: `${row.company} ${row.kind}${row.score ? ` ${row.score}` : ""}, ${fmtDay(String(row.logical_date))}`,
      actionId: out.action_id ?? null,
      view: { title: "Callback saved", value: `${row.company} ${row.kind}`, detail: [row.score, fmtDay(String(row.logical_date))].filter(Boolean).join(" · ") },
    };
    // No application for this company: offer to add one. Nothing is created automatically.
    if ((out as { has_application?: boolean }).has_application === false) {
      const draft: Resolved = { company: String(row.company), position: null, applied_date: null, status: null };
      saved.offer = { tool: "add_application", resolved: draft, title: `No application for ${row.company} yet. Add one?`, missing: missingAppFields(draft) };
    }
    return saved;
  },
};
