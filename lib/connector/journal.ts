// add_journal_entry for the Claude connector: a work or personal journal entry, saved as chat's
// add_note saves one (notes.kind 'journal' or 'personal'), with the owner's words byte for byte.
// Write only: no connector tool reads journals back, and the receipt doesn't repeat the text.
// undo_last takes back an entry this tool wrote, by its action_id, and no other journal entry.

import { saveNote } from "@/lib/agent/tools/notes/saveNote";
import { fmtDay } from "@/lib/date";
import { NO_SOURCE, refused, sourceText } from "./args";
import type { ConnectorTool } from "./types";
import { ownerToday } from "./weight";
import { ownWords } from "./words";

export const ADD_JOURNAL_ENTRY_TOOL = "mcp:add_journal_entry";

const KINDS = { work: "journal", personal: "personal" } as const;

export const addJournalEntryTool: ConnectorTool = {
  name: "add_journal_entry",
  title: "Add a journal entry",
  description:
    "Saves an entry to the owner's work or personal journal in TALOS, for today. Only when the owner asks for it to go in their journal; never on your own. " +
    "text is the entry copied exactly from the owner's words (no rewording, fixing or summarizing), without a label like 'journal:'. " +
    "journal: 'work' or 'personal'; leave it out if they didn't say, and the tool asks. Journals can't be read back through this connector. " +
    "To take an entry back, pass its receipt's action_id to undo_last. The result is saved (with a receipt), needs_input (ask its question) or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  writesJournal: true,
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["text", "source_text"],
    properties: {
      text: { type: "string", description: "The entry, copied exactly from the owner's message." },
      journal: { type: "string", enum: ["work", "personal"], description: "Which journal. Leave out if the owner didn't say." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input, { now }) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    if (typeof input.text !== "string" || !input.text.trim()) return { status: "needs_input", question: "What should the entry say?" };
    // The owner's bytes: the span of their message the text matches, not the text as passed.
    const body = ownWords(input.text, text);
    if (!body) return refused("text isn't in the owner's words exactly, so it wasn't saved. Copy it from their message without changes.", "not_in_source_text");
    if (input.journal == null || input.journal === "") return { status: "needs_input", question: "Work journal or personal journal?", options: ["work", "personal"] };
    if (input.journal !== "work" && input.journal !== "personal") return refused("journal must be 'work' or 'personal'.", "invalid_input");

    const date = await ownerToday(db, now);
    const out = await saveNote(db, { kind: KINDS[input.journal], date, body }, ADD_JOURNAL_ENTRY_TOOL);
    if (out?.status !== "saved" || !out.row) throw new Error("add_note failed");
    const row = out.row;
    return {
      status: "saved",
      receipt: {
        summary: `Saved to your ${input.journal} journal for ${fmtDay(String(row.logical_date))}. Journals can't be read back through this connector.`,
        table: "notes",
        row_id: String(row.id),
        logical_date: String(row.logical_date),
        action_id: out.action_id ?? null,
        journal: input.journal,
      },
    };
  },
};
