import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const content = defineExport({
  key: "content", label: "Content", group: "Journals", order: "newest first", archive: "content",
  load: () => notepadExport("content"),
});
