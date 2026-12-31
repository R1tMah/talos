import { fmtDay } from "@/lib/date";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { dueFrom } from "./dueFrom";
import { saveReminder } from "./saveReminder";

// "remind me to ...", "reminder: ..." prefixes. Everything after is the owner's text.
const REMIND_PREFIX = /^\s*(?:remind\s+me\s+(?:to\s+)?|reminder\s*[:\-–—]?\s*|don'?t\s+forget\s+(?:to\s+)?)/i;

export const addReminder: ToolDef = {
  name: "add_reminder",
  display: "Reminder",
  definition: {
    name: "add_reminder",
    description:
      "Something the owner wants to be reminded of, e.g. 'remind me to call the landlord', 'renew passport by Nov 1'. " +
      "Never for job applications: 'apply to X' is plan_application and 'applied to X' is add_application. Not for logging something already done. " +
      "Not for a 'long term reminder' (add_long_term_reminder).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["text", "due_text", "confidence"],
      properties: {
        text: { type: "string", description: "What to remember, copied exactly from the message, without 'remind me to' and without the due date." },
        due_text: { type: ["string", "null"], description: "The due date exactly as the owner wrote it ('tomorrow', 'friday', 'Nov 1'). Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    // The owner's own words: the model's span if it appears verbatim, else the message
    // minus a leading "remind me to".
    const m = ctx.text.match(REMIND_PREFIX);
    const body = verbatim(input.text, ctx.text) ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The reminder is empty." };
    const dueText = verbatim(input.due_text, ctx.text);
    const due = dueFrom(dueText, ctx.today);
    const fields: [string, string][] = [["Reminder", body]];
    if (due) fields.push(["Due", fmtDay(due)]);
    else if (dueText) fields.push(["Due", `"${dueText}" (not read as a date)`]);
    return { status: "ready", resolved: { body, due, date: ctx.today }, fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await saveReminder(db, { body: r.body, due: r.due, date: r.date }, "add_reminder");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const body = String(out.row.body);
    const short = body.length > 60 ? `${body.slice(0, 60)}…` : body;
    return {
      status: "saved", label: `Reminder: ${short}${out.row.due_date ? `, due ${fmtDay(String(out.row.due_date))}` : ""}`, actionId: out.action_id ?? null,
      view: { title: "Reminder saved", value: body, ...(out.row.due_date ? { detail: `Due ${fmtDay(String(out.row.due_date))}` } : {}) },
    };
  },
};
