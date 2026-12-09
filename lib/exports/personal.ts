import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const personal = defineExport({
  key: "personal", label: "Personal Journal", group: "Journals", order: "newest first", archive: "personal",
  load: () => notepadExport("personal"),
});
