import { createClient } from "@/utils/supabase/client";
import { loadJournalEntries } from "../loadJournalEntries";
import { defineExport } from "./defineExport";

export const journals = defineExport({
  key: "journals", label: "All journal entries", group: "Journals", order: "newest first",
  load: async () => {
    const db = createClient();
    const [{ data: owner, error: ownerError }, { data: categories, error: categoryError }] = await Promise.all([
      db.rpc("is_owner"),
      db.from("journals").select("id,name").is("deleted_at", null),
    ]);
    if (ownerError || categoryError) throw ownerError ?? categoryError;
    const names = new Map(categories.map((category) => [category.id, category.name]));
    const entries = await loadJournalEntries("uncategorized", undefined, owner === true, true, new AbortController().signal);
    return {
      table: {
        title: "All journal entries",
        columns: [
          { key: "date", label: "Date" },
          { key: "created", label: "Created" },
          { key: "category", label: "Category" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text" },
        ],
        rows: entries.filter((entry) => !entry.journal_id || names.has(entry.journal_id)).map((entry) => ({
          date: entry.logical_date,
          created: entry.created_at,
          category: entry.journal_id ? names.get(entry.journal_id)!
            : entry.kind === "journal" ? "Work" : entry.kind === "content" ? "Content"
            : entry.kind === "personal" ? "Personal" : "Uncategorized",
          title: entry.title ?? "",
          text: entry.body,
        })),
        body: "text",
      },
    };
  },
});
