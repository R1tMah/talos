import { createClient } from "@/utils/supabase/client";
import { toHM } from "./date";
import type { ExportDef } from "./exports/ExportDef";
import { rowsOrThrow } from "./exports/rowsOrThrow";
import type { CustomJournal } from "./journals";

/** Export definition for one user-created custom journal, matching built-in notepad exports. */
export function customJournalExport(journal: CustomJournal): ExportDef {
  return {
    key: `journal-${journal.id}`,
    label: journal.name,
    group: "Journals",
    order: "newest first",
    load: async () => {
      const rows = rowsOrThrow(
        await createClient()
          .from("notes")
          .select("*")
          .eq("kind", "custom")
          .eq("journal_id", journal.id)
          .is("deleted_at", null)
          .order("logical_date", { ascending: false })
          .order("created_at", { ascending: false }),
      );
      return {
        table: {
          title: journal.name,
          columns: [{ key: "date", label: "Date" }, { key: "time", label: "Time" }, { key: "text", label: "Text" }],
          rows: rows.map((r) => ({ date: r.logical_date, time: toHM(new Date(r.created_at)), text: r.body })),
          body: "text",
        },
      };
    },
  };
}
