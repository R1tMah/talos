// add_talos_improvement for the Claude connector (spec: tmp/builders/connector-spec-v2.md, slice 2):
// an idea, fix or feature for TALOS, saved as chat's add_note saves one with the Talos
// Improvements kind (notes.kind = 'talos'), through the same function (saveNote). The text
// is the owner's, byte for byte. Only this kind here: journal entries go through add_journal_entry and write_journal_entry, and no connector tool reads journals.

import { saveNote } from "@/lib/agent/tools/notes/saveNote";
import { fmtDay } from "@/lib/date";
import { addJournalEntryTool } from "./journal";
import type { ConnectorTool, ToolOutcome } from "./types";
import { ownerToday } from "./weight";
import { ownWords } from "./words";

export const ADD_TALOS_IMPROVEMENT_TOOL = "mcp:add_talos_improvement";

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });
const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);

const addTalosImprovement: ConnectorTool = {
  name: "add_talos_improvement",
  title: "Add a Talos Improvement",
  description:
    "Adds an idea, fix or feature for the TALOS app to the owner's Talos Improvements list. text is the idea copied exactly from the owner's words " +
    "(no rewording or fixing), without a label like 'add to talos:'. Not for journal entries or content ideas. " +
    "The result is saved (with a receipt) or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["text", "source_text"],
    properties: {
      text: { type: "string", description: "The idea, copied exactly from the owner's message." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input, { now }) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    if (typeof input.text !== "string" || !input.text.trim()) return { status: "needs_input", question: "What's the improvement?" };
    // The owner's bytes: the span of their message the text matches, not the text as passed.
    const body = ownWords(input.text, text);
    if (!body) return refused("text isn't in the owner's words exactly, so it wasn't saved. Copy it from their message without changes.", "not_in_source_text");

    const date = await ownerToday(db, now);
    const out = await saveNote(db, { kind: "talos", date, body }, ADD_TALOS_IMPROVEMENT_TOOL);
    if (out?.status !== "saved" || !out.row) throw new Error("add_note failed");
    const row = out.row;
    return {
      status: "saved",
      receipt: {
        summary: `Talos improvement: ${clip(String(row.body))} (${fmtDay(String(row.logical_date))}).`,
        table: "notes",
        row_id: String(row.id),
        logical_date: String(row.logical_date),
        action_id: out.action_id ?? null,
        text: String(row.body),
      },
    };
  },
};

export const noteTools: ConnectorTool[] = [addTalosImprovement, addJournalEntryTool];
