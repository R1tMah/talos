import { fmtDay } from "@/lib/date";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { LONG_TERM_PREFIX } from "./LONG_TERM_PREFIX";
import { dueFrom } from "./dueFrom";
import { saveReminder } from "./saveReminder";

/** "Mar 3", or "Mar 3, 2028" when it's not this year: long-term dates can be years out. */
const fmtFar = (d: string, today: string) => (d.slice(0, 4) === today.slice(0, 4) ? fmtDay(d) : `${fmtDay(d)}, ${d.slice(0, 4)}`);

export const addLongTermReminder: ToolDef = {
  name: "add_long_term_reminder",
  display: "Long-term reminder",
  definition: {
    name: "add_long_term_reminder",
    description:
      "A long-term reminder: something to remember months out, kept on its own tab until the day the owner wants it shown. " +
      "Always when the message says 'long term reminder' ('add a long term reminder to renew my passport, show it Feb 1, due Mar 15'). " +
      "show_text is when it should start showing up ('show it Feb 1', 'surface in 6 months', 'starting March 2027'); due_text is the deadline ('due', 'by').",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["text", "show_text", "due_text", "confidence"],
      properties: {
        text: { type: "string", description: "What to remember, copied exactly from the message, without 'add a long term reminder to' and without the dates." },
        show_text: { type: ["string", "null"], description: "When it should start showing, exactly as the owner wrote it ('Feb 1', 'in 6 months'). Null if not said." },
        due_text: { type: ["string", "null"], description: "The due date exactly as the owner wrote it. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    // The owner's own words: the model's span if it appears verbatim, else the message
    // minus a leading "add a long term reminder to".
    const m = ctx.text.match(LONG_TERM_PREFIX);
    const body = verbatim(input.text, ctx.text) ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The reminder is empty." };
    const showText = verbatim(input.show_text, ctx.text);
    const dueText = verbatim(input.due_text, ctx.text);
    const surface = dueFrom(showText, ctx.today);
    const due = dueFrom(dueText, ctx.today);
    if (dueText && !due) return { status: "invalid", detail: `Couldn't read the due date ("${dueText}"). Say a date, like "Mar 15, 2027".` };
    if (surface && due && surface > due) return { status: "invalid", detail: `It would show up (${fmtFar(surface, ctx.today)}) after it's due (${fmtFar(due, ctx.today)}).` };
    const resolved: Resolved = { body, surface, due, date: ctx.today };
    if (!surface) {
      return {
        status: "missing", resolved,
        title: `Long-term reminder: ${body.length > 40 ? `${body.slice(0, 40)}…` : body}`,
        missing: [{ name: "surface", label: showText ? `Show on TALOS from ("${showText}")` : "Show on TALOS from", type: "date" }],
      };
    }
    const fields: [string, string][] = [["Reminder", body], ["Shows on TALOS", fmtFar(surface, ctx.today)]];
    if (due) fields.push(["Due", fmtFar(due, ctx.today)]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const v = String(values.surface ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Pick the day it should show up on TALOS.";
    if (r.due && v > String(r.due)) return "It should show up on or before the due date.";
    return { ...r, surface: v };
  },
  async commit(r, db) {
    const out = await saveReminder(db, { body: r.body, due: r.due, date: r.date, surface: r.surface }, "add_long_term_reminder");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const body = String(out.row.body);
    const short = body.length > 60 ? `${body.slice(0, 60)}…` : body;
    return { status: "saved", label: `Long-term reminder: ${short}, shows ${fmtFar(String(r.surface), String(r.date))}`, actionId: out.action_id ?? null };
  },
};
