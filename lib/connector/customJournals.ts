// write_journal_entry: an entry in one of the user's own journals (public.journals), by name.
// Write only, like add_journal_entry: no connector tool reads any journal back (the owner's call,
// 2026-12-24), and the receipt never repeats the text. toolsFor() injects the user's live
// journal names into the schema on every request, since the model has to pick one.

import { saveNote } from "@/lib/agent/tools/notes/saveNote";
import { fmtDay } from "@/lib/date";
import { findCustomJournal, type CustomJournal } from "@/lib/journals";
import { NO_SOURCE, refused, sourceText } from "./args";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";
import { ownerToday } from "./weight";
import { ownWords } from "./words";

export const WRITE_JOURNAL_ENTRY_TOOL = "mcp:write_journal_entry";

const BUILT_IN_NAMES = new Set(["work", "work journal", "personal", "personal journal"]);

async function loadLiveJournals(db: ConnectorDb): Promise<CustomJournal[]> {
  const { data, error } = await db
    .from("journals")
    .select("id, name")
    .is("deleted_at", null)
    .order("position")
    .order("id");
  if (error) throw new Error("couldn't read custom journals");
  return (data ?? []).map((j) => ({ id: j.id, name: j.name }));
}

function resolveJournal(
  journals: readonly CustomJournal[],
  raw: unknown,
): { ok: true; journal: CustomJournal } | { ok: false; outcome: ToolOutcome } {
  if (!journals.length) {
    return {
      ok: false,
      outcome: refused("You don't have any custom journals yet. Create one in TALOS > Journals.", "no_custom_journals"),
    };
  }
  const names = journals.map((j) => j.name);
  if (raw == null || (typeof raw === "string" && !raw.trim())) {
    return { ok: false, outcome: { status: "needs_input", question: "Which custom journal?", options: names } };
  }
  if (typeof raw !== "string") {
    return { ok: false, outcome: refused("journal must be the name of one of your custom journals.", "invalid_input") };
  }
  const hit = findCustomJournal(journals, raw);
  if (hit) return { ok: true, journal: hit };
  if (BUILT_IN_NAMES.has(raw.trim().toLowerCase())) {
    return { ok: false, outcome: refused("Use add_journal_entry for your work or personal journal.", "use_add_journal_entry") };
  }
  return {
    ok: false,
    outcome: refused(`No custom journal named "${raw.trim()}". Available: ${names.join(", ")}.`, "unknown_journal"),
  };
}

export const writeJournalEntryTool: ConnectorTool = {
  name: "write_journal_entry",
  title: "Write to a custom journal",
  description:
    "Saves an entry to one of the user's custom journals in TALOS, for today. Only when the user asks to log to one of their custom journals; never on your own. " +
    "For the built-in work or personal journal, use add_journal_entry instead. " +
    "text is the entry copied exactly from the user's words (no rewording, fixing or summarizing), without a label like 'dreams:'. " +
    "journal is the custom journal's name; leave it out if they didn't say, and the tool asks. Journals can't be read back through this connector. " +
    "To take an entry back, pass its receipt's action_id to undo_last.",
  annotations: { readOnlyHint: false, destructiveHint: false },
  writesJournal: true,
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["text", "source_text"],
    properties: {
      text: { type: "string", description: "The entry, copied exactly from the user's message." },
      journal: { type: "string", description: "Which custom journal. Leave out if the user didn't say." },
      source_text: { type: "string", description: "The user's message, copied exactly." },
    },
  },

  async run(db, input, { now }) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    if (typeof input.text !== "string" || !input.text.trim()) return { status: "needs_input", question: "What should the entry say?" };
    const body = ownWords(input.text, text);
    if (!body) return refused("text isn't in the owner's words exactly, so it wasn't saved. Copy it from their message without changes.", "not_in_source_text");

    const journals = await loadLiveJournals(db);
    const picked = resolveJournal(journals, input.journal);
    if (!picked.ok) return picked.outcome;

    const date = await ownerToday(db, now);
    const out = await saveNote(db, { kind: "custom", journalId: picked.journal.id, date, body }, WRITE_JOURNAL_ENTRY_TOOL);
    if (out?.status !== "saved" || !out.row) throw new Error("add_note failed");
    const row = out.row;
    return {
      status: "saved",
      receipt: {
        summary: `Saved to your ${picked.journal.name} journal for ${fmtDay(String(row.logical_date))}. Journals can't be read back through this connector.`,
        table: "notes",
        row_id: String(row.id),
        logical_date: String(row.logical_date),
        action_id: out.action_id ?? null,
        journal: picked.journal.name,
      },
    };
  },
};

/** Attaches the user's live custom journal names to write_journal_entry. */
export function withCustomJournals(tool: ConnectorTool, journals: readonly CustomJournal[]): ConnectorTool {
  if (!journals.length || tool.name !== "write_journal_entry") return tool;
  const names = journals.map((j) => j.name);
  const props = (tool.inputSchema.properties ?? {}) as Record<string, Record<string, unknown>>;
  return {
    ...tool,
    description: `${tool.description} Available custom journals: ${names.join(", ")}.`,
    inputSchema: {
      ...tool.inputSchema,
      properties: {
        ...props,
        journal: { ...props.journal, enum: names },
      },
    },
  };
}

export const customJournalTools: ConnectorTool[] = [writeJournalEntryTool];
