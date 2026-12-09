import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const aiassisted = defineExport({
  key: "aiassisted", label: "AI-Assisted Mocks", group: "Interviews", order: "newest first", archive: "aiassisted",
  load: () => notepadExport("aiassisted"),
});
