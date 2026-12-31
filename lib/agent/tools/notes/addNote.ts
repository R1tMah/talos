import { PRIVATE_KINDS } from "@/lib/privateJournals/PRIVATE_KINDS";
import { journalReceiptLabel } from "../../journalReceiptLabel";
import { JOURNAL_HINT } from "../../JOURNAL_HINT";
import type { Check } from "../Check";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { saveNote } from "./saveNote";

// "content idea: ...", "talos: ..." labels. Everything after is saved byte for byte. The separator
// is required, so a message that only starts with the word keeps it.
const NOTE_PREFIX = /^\s*(?:content ideas?|content|add to talos|talos improvements?|talos idea|talos)\s*[:\-–—]\s*/i;

/** What a journal entry's receipt calls its journal. */
const JOURNAL_NAMES: Record<string, string> = { journal: "Work journal", personal: "Personal journal", uncategorized: "Uncategorized" };

export const addNote: ToolDef = {
  name: "add_note",
  display: "Note",
  definition: {
    name: "add_note",
    description:
      "A content idea or an idea for this app (Talos), e.g. 'content idea: day in the life', 'add to talos: a watch tab'. " +
      "Never a journal or diary entry: those aren't yours to file. " +
      "Copy the note's words exactly; don't rewrite, shorten or fix them.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "text", "confidence"],
      properties: {
        kind: { type: "string", enum: ["content", "talos"], description: "content = an idea for content to make; talos = an idea, fix or feature for this app (Talos)." },
        text: { type: ["string", "null"], description: "The note's words copied exactly from the message, without a 'content idea:' label. Null if the whole message is the note." },
        confidence,
      },
    },
  },
  // Content and Talos ideas only. Journal entries are routed by code before any model call
  // (lib/agent/journalRoute.ts) and committed straight from there, so a model's reading that
  // names a journal is refused here.
  async check(input, ctx): Promise<Check> {
    if (input.kind !== "content" && input.kind !== "talos") return { status: "invalid", detail: JOURNAL_HINT };
    const kind = input.kind;
    // The owner's own words: the model's span if it appears verbatim in the message
    // (needed when the note shares a message with other items), else the whole
    // message minus a leading label.
    const span = verbatim(input.text, ctx.text);
    const m = ctx.text.match(NOTE_PREFIX);
    const body = span ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The note is empty." };
    return {
      status: "ready",
      resolved: { kind, date: ctx.today, body },
      fields: [["Kind", kind === "talos" ? "Talos improvement" : "Content idea"], ["Text", body]],
      warnings: [],
    };
  },
  async commit(r, db) {
    const journalId = typeof r.journal_id === "string" ? r.journal_id : null;
    // saveNote seals a journal entry for an account with private journals on.
    const out = await saveNote(db, { kind: r.kind, date: r.date, body: r.body, journalId }, "add_note");
    if (out?.status !== "saved") return { status: "failed" };
    const kind = String(r.kind);
    if (PRIVATE_KINDS.includes(kind)) {
      // Names where it went and the day, never the words, for every account.
      const label = kind === "custom" && typeof r.journal_name === "string" ? r.journal_name : JOURNAL_NAMES[kind] ?? "Journal";
      const date = String(out.row?.logical_date ?? r.date);
      const actionId = out.action_id ?? null;
      return {
        status: "saved",
        label: journalReceiptLabel(label, date),
        actionId,
        journal: {
          status: "saved", destination: { key: kind === "custom" ? journalId ?? "custom" : kind, label }, date, actionId,
          noteId: out.row?.id != null ? String(out.row.id) : null,
        },
      };
    }
    const body = String(r.body);
    return { status: "saved", label: `${kind === "talos" ? "Talos improvement" : "Content idea"}: ${body.length > 60 ? `${body.slice(0, 60)}…` : body}`, actionId: out.action_id ?? null };
  },
};
