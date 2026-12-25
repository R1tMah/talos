import { defineExport } from "./defineExport";
import { loadJournalExportRows } from "./loadJournalExportRows";

export const journals = defineExport({
  key: "journals", label: "All journal entries", group: "Journals", order: "newest first",
  load: async () => ({
    table: {
      title: "All journal entries",
      columns: [
        { key: "date", label: "Date" },
        { key: "created", label: "Created" },
        { key: "category", label: "Category" },
        { key: "title", label: "Title" },
        { key: "text", label: "Text" },
      ],
      rows: await loadJournalExportRows(),
      body: "text",
    },
  }),
});
