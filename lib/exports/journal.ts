import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const journal = defineExport({
  key: "journal", label: "Work Journal", group: "Journals", order: "newest first", archive: "journal",
  load: () => notepadExport("journal"),
});
