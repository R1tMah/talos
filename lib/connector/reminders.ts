// The Claude connector's reminders (spec: tmp/builders/connector-spec-v2.md, slice 2, spec 5.9).
//
// Two tables, as TALOS keeps them. A general reminder is a `reminders` row: it shows in the
// TALOS reminders banner (open_reminders) from its show-from day on. A later show-from day is
// stored as surface_date, as Long-Term Reminders store it, so until then it sits on that tab.
// An apply-to reminder is an `application_reminders` row: the "To apply" list
// (open_application_reminders). The writes go through chat's functions (saveReminder,
// saveApplicationReminder in lib/agent/tools.ts) and the complete_reminder database function
// the Tabs page uses, each logging an actions row, so undo_last reverses them.
//
// Dates: Claude turns the owner's "Friday" into a calendar date. That can't be checked against
// their words, so code checks it is a real date from today (the 4am logical day) to two years
// out, and the receipt says the day back ("Set for Fri Dec 4") so a wrong one is easy to spot.

import { saveApplicationReminder } from "@/lib/agent/tools/recruiting/saveApplicationReminder";
import { saveReminder } from "@/lib/agent/tools/reminders/saveReminder";
import { rpc } from "@/lib/agent/tools/rpc";
import { fmtDay, fmtDow } from "@/lib/date";
import { realDate } from "./food";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";
import { ownerToday } from "./weight";
import { ownWords } from "./words";

export const ADD_REMINDER_TOOL = "mcp:add_reminder";
export const COMPLETE_REMINDER_TOOL = "mcp:complete_reminder";

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });
const ask = (question: string, options?: string[]): ToolOutcome => (options ? { status: "needs_input", question, options } : { status: "needs_input", question });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "Fri Dec 4", with the year when it isn't this year's ("Mon Mar 1, 2027"). */
export function fmtSetFor(date: string, today: string): string {
  return `${fmtDow(date)} ${fmtDay(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : `, ${date.slice(0, 4)}`}`;
}

/** The last day a reminder can be set for: two years from today (Feb 29 becomes Feb 28). */
export function latestDay(today: string): string {
  const y = Number(today.slice(0, 4)) + 2;
  const md = today.slice(5);
  return md === "02-29" ? `${y}-02-28` : `${y}-${md}`;
}

// ---- add_reminder ----------------------------------------------------------------------

const addReminder: ConnectorTool = {
  name: "add_reminder",
  title: "Add a reminder",
  description:
    "Adds a reminder to TALOS. A general one (text) shows in the TALOS reminders banner from show_from on (default today). " +
    "show_from is a calendar date (YYYY-MM-DD) you work out from the owner's words ('Friday' is the next Friday, days start at 4am); " +
    "if their words don't name one day ('sometime next week'), pass their words as show_from and the tool asks. " +
    "A reminder to apply to a job (application: the company, plus position) goes on the To apply list instead, which has no date. " +
    "application and position are copied from the owner's words; text can use the owner's words or your own words. Only after the owner said yes to a reminder. " +
    "The result is saved (repeat its receipt, which says the day it's set for), needs_input (ask its question), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["source_text"],
    properties: {
      text: { type: "string", description: "What to remember (in the owner's words or your own words), without the date." },
      show_from: { type: "string", description: "The day it should show up, YYYY-MM-DD. Leave out for today." },
      application: { type: "string", description: "Only for a reminder to apply to a job: the company, as the owner wrote it." },
      position: { type: "string", description: "With application: the role, as the owner wrote it." },
      source_text: { type: "string", description: "Every message the owner sent about this reminder, exactly as written, in order, one per line." },
    },
  },

  async run(db, input, { now }) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    for (const k of ["text", "show_from", "application", "position"]) {
      if (input[k] != null && typeof input[k] !== "string") return refused(`${k} must be text.`, "bad_input");
    }
    const given = (k: string) => (typeof input[k] === "string" && (input[k] as string).trim() ? (input[k] as string).trim() : null);
    const today = await ownerToday(db, now);

    // The day, checked the same way for both kinds of reminder.
    const show = given("show_from") ?? today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(show) || !realDate(show)) {
      return ask(`Which day should it show up? "${show}" isn't one calendar date.`);
    }
    // One rule for every date, as the spec sets it: a real day from today to two years out, said
    // back in the receipt. Dates in the owner's words aren't matched against it: they may be about
    // something else ("the invoice dated 2026-11-20").
    if (show < today) return refused(`${fmtSetFor(show, today)} has already passed (today is ${fmtSetFor(today, today)}). Nothing was saved.`, "past_date");
    const last = latestDay(today);
    if (show > last) return refused(`${fmtSetFor(show, today)} is more than two years out (the latest is ${fmtSetFor(last, today)}). Nothing was saved.`, "too_far");

    // ---- An apply-to reminder: the To apply list.
    const company = given("application");
    if (company) {
      const c = ownWords(company, text);
      if (!c) return refused(`"${company}" isn't in the owner's words, so it can't be the company.`, "not_in_source_text");
      const position = given("position");
      if (!position) return ask(`Which position at ${c} should go on the To apply list?`);
      const p = ownWords(position, text);
      if (!p) return refused(`"${position}" isn't in the owner's words, so it can't be the position.`, "not_in_source_text");
      if (show !== today) {
        return ask(`The To apply list has no dates: ${c} ${p} would go on it now. Add it now, or save a general reminder for that day instead?`);
      }
      const out = await saveApplicationReminder(db, { company: c, position: p, date: today }, ADD_REMINDER_TOOL);
      if (out?.status === "conflict") return refused(`${c} ${p} is already on the To apply list. Nothing was added.`, "already_listed");
      if (out?.status !== "saved" || !out.row) throw new Error("add_application_reminder failed");
      const row = out.row;
      return {
        status: "saved",
        receipt: {
          summary: `To apply: ${String(row.company)}, ${String(row.position)}. Set for today, ${fmtSetFor(today, today)}: it's on the To apply list now.`,
          table: "application_reminders",
          row_id: String(row.id),
          logical_date: String(row.noted_date ?? today),
          action_id: out.action_id ?? null,
          company: String(row.company),
          position: String(row.position),
          show_from: today,
        },
      };
    }
    if (given("position")) return refused("position goes with application (the company to apply to).", "bad_input");

    // ---- A general reminder: prefer the owner's exact bytes when matched, else allow the AI's wording.
    const raw = given("text");
    if (!raw) return ask("What should the reminder say?");
    const body = ownWords(raw, text) ?? raw;

    // A later day is the Long-Term Reminders "show from" day; today is an ordinary reminder.
    const surface = show > today ? show : null;
    if (surface) {
      const { data, error } = await db.rpc("is_owner");
      if (error || data !== true) return refused("Long-term reminders are only available to the account owner.", "owner_only");
    }
    const out = await saveReminder(db, { body, due: null, date: today, surface }, ADD_REMINDER_TOOL);
    if (out?.status !== "saved" || !out.row) throw new Error("add_reminder failed");
    const row = out.row;
    const where = surface
      ? `It's on the Long-Term Reminders tab now and joins the TALOS reminders banner on ${fmtSetFor(show, today)}.`
      : `It's in the TALOS reminders banner now.`;
    return {
      status: "saved",
      receipt: {
        summary: `Reminder: "${String(row.body)}". Set for ${fmtSetFor(show, today)}. ${where}`,
        table: "reminders",
        row_id: String(row.id),
        logical_date: String(row.noted_date ?? today),
        action_id: out.action_id ?? null,
        text: String(row.body),
        show_from: show,
      },
    };
  },
};

// ---- Reading open reminders ------------------------------------------------------------

interface Open {
  kind: "reminder" | "to_apply";
  id: string;
  label: string;
  show_from: string | null;
  due: string | null;
  company?: string;
  position?: string;
}

/** Every open reminder: general ones (shown yet or not) and To apply entries. */
async function loadOpen(db: ConnectorDb): Promise<Open[]> {
  const [gen, apply] = await Promise.all([
    db.from("reminders").select("id, body, due_date, surface_date, created_at").is("deleted_at", null).is("done_at", null).order("created_at"),
    db.from("open_application_reminders").select("id, company, position, noted_date, created_at").order("created_at"),
  ]);
  if (gen.error || apply.error || !gen.data || !apply.data) throw new Error("couldn't read reminders");
  return [
    ...gen.data.map((r): Open => ({ kind: "reminder", id: r.id, label: r.body, show_from: r.surface_date, due: r.due_date })),
    ...apply.data.map((r): Open => ({
      kind: "to_apply", id: String(r.id), label: `Apply to ${r.company} (${r.position})`, show_from: null, due: null,
      company: String(r.company), position: String(r.position),
    })),
  ];
}

const listReminders: ConnectorTool = {
  name: "list_reminders",
  title: "List open reminders",
  description:
    "The owner's open TALOS reminders: the ones in the reminders banner now, the ones set for a later day (with that day), " +
    "and the To apply list (company and position). Each has a reminder_id, which complete_reminder takes. An empty list says \"none saved\".",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, properties: {} },

  async run(db, _input, { now }) {
    const [today, open] = await Promise.all([ownerToday(db, now), loadOpen(db)]);
    const now_ = open.filter((o) => o.kind === "reminder" && (!o.show_from || o.show_from <= today));
    const later = open.filter((o) => o.kind === "reminder" && o.show_from && o.show_from > today)
      .sort((a, b) => String(a.show_from).localeCompare(String(b.show_from)));
    const apply = open.filter((o) => o.kind === "to_apply");
    const gen = (o: Open) => ({ reminder_id: o.id, text: o.label, ...(o.show_from ? { show_from: o.show_from } : {}), ...(o.due ? { due: o.due } : {}) });
    const parts = [
      now_.length ? `In the banner: ${now_.map((o) => `"${o.label}"${o.due ? ` (due ${fmtSetFor(o.due, today)})` : ""}`).join("; ")}.` : "In the banner: none saved.",
      later.length ? `Set for later: ${later.map((o) => `"${o.label}" (${fmtSetFor(String(o.show_from), today)})`).join("; ")}.` : "Set for later: none saved.",
      apply.length ? `To apply: ${apply.map((o) => `${o.company} (${o.position})`).join("; ")}.` : "To apply: none saved.",
    ];
    return {
      status: "ok",
      data: {
        today,
        banner: now_.length ? now_.map(gen) : "none saved",
        later: later.length ? later.map(gen) : "none saved",
        to_apply: apply.length ? apply.map((o) => ({ reminder_id: o.id, company: o.company, position: o.position })) : "none saved",
        summary: parts.join(" "),
      },
    };
  },
};

// ---- complete_reminder -----------------------------------------------------------------

/**
 * Words for matching: split on spaces, lower case, with punctuation around a word dropped but
 * not inside or after letters that carry meaning ("C++", "C#", "landlord." is "landlord"), in
 * any script. A few words that don't tell reminders apart are left out.
 */
const SKIP = new Set(["the", "a", "an", "to", "my", "reminder", "about", "for"]);
const words = (s: string) =>
  s.toLowerCase().split(/[\s/]+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, "")).filter((w) => w && !SKIP.has(w));

/** One rule: a reminder matches when every word of what the owner said is a word of it. */
export function matchReminders(said: string, open: Open[]): Open[] {
  const q = words(said);
  if (!q.length) return [];
  return open.filter((o) => {
    const mine = new Set(words(o.label));
    return q.every((w) => mine.has(w));
  });
}

/** A reminder as the owner tells it apart: its words, plus its day when it has one. */
const labelOf = (o: Open, today: string) =>
  o.label + (o.show_from ? ` (set for ${fmtSetFor(o.show_from, today)})` : "") + (o.due ? ` (due ${fmtSetFor(o.due, today)})` : "");
const optionOf = (o: Open, today: string) => `${labelOf(o, today)} [reminder_id ${o.id}]`;

const completeReminder: ConnectorTool = {
  name: "complete_reminder",
  title: "Mark a reminder done",
  description:
    "Marks one open TALOS reminder done (off the banner, kept as done; undo_last brings it back). " +
    "Pass reminder_id (from list_reminders or an option this tool gave), or text: words from the reminder as the owner said them. " +
    "If several match, it returns needs_input with options: show the owner the reminders (not the ids), then call again with reminder_id set to the id in the one they pick. " +
    "A To apply entry is removed from the list (dismissed, as the Applications tab's dismiss does; undo_last brings it back): no application is made. " +
    "When the owner says they applied, use add_application instead, which makes the application and checks the entry off.",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["source_text"],
    properties: {
      reminder_id: { type: "string", description: "The reminder_id from list_reminders or from an option this tool returned." },
      text: { type: "string", description: "Words from the reminder, as the owner said them ('landlord')." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input, { now }) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    const id = typeof input.reminder_id === "string" && input.reminder_id.trim() ? input.reminder_id.trim() : null;
    const said = typeof input.text === "string" && input.text.trim() ? input.text.trim() : null;
    if (id && !UUID.test(id)) return refused("reminder_id must be an id from list_reminders or from an option this tool gave.", "bad_input");
    if (!id && !said) return ask("Which reminder is done?");

    const [today, open] = await Promise.all([ownerToday(db, now), loadOpen(db)]);
    let hits: Open[];
    if (id) {
      hits = open.filter((o) => o.id === id);
      if (!hits.length) return refused("No open reminder has that reminder_id (it may be done already). Nothing was changed.", "not_found");
    } else {
      hits = matchReminders(said!, open);
      if (!hits.length) return refused(`No open reminder matches "${said}". Nothing was changed.`, "not_found");
      if (hits.length > 1) {
        return ask(`"${said}" matches ${hits.length} open reminders: ${hits.map((o) => labelOf(o, today)).join("; ")}. Which one?`, hits.map((o) => optionOf(o, today)));
      }
    }

    const r = hits[0];
    // A To apply entry is removed from the list, as the Applications tab's dismiss does. Applying is
    // add_application's job (it makes the application and checks the entry off).
    if (r.kind === "to_apply") {
      const gone = await rpc(db, "dismiss_application_reminder", { p_id: r.id, p_tool: COMPLETE_REMINDER_TOOL });
      if (gone?.status === "not_found") return refused(`"${r.label}" is already off the To apply list. Nothing was changed.`, "not_found");
      if (gone?.status !== "saved" || !gone.row) throw new Error("dismiss_application_reminder failed");
      return {
        status: "saved",
        receipt: {
          summary: `Removed "${r.label}" from the To apply list. No application was made.`,
          table: "application_reminders",
          row_id: String(gone.row.id),
          logical_date: null,
          action_id: gone.action_id ?? null,
          text: r.label,
        },
      };
    }
    const out = await rpc(db, "complete_reminder", { p_id: r.id, p_tool: COMPLETE_REMINDER_TOOL });
    if (out?.status === "not_found") return refused(`"${r.label}" is already done or dismissed. Nothing was changed.`, "not_found");
    if (out?.status !== "saved" || !out.row) throw new Error("complete_reminder failed");
    return {
      status: "saved",
      receipt: {
        summary: `Done: "${String(out.row.body)}". It's off the reminders banner.`,
        table: "reminders",
        row_id: String(out.row.id),
        logical_date: null,
        action_id: out.action_id ?? null,
        text: String(out.row.body),
      },
    };
  },
};

export const reminderTools: ConnectorTool[] = [addReminder, listReminders, completeReminder];
