import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const journal = defineExport({
  key: "journal", label: "Work Journal", group: "Journals", order: "newest first", ownerOnly: true,
  settingsOnly: "Retired built-in journal; historical notes stay exportable from Settings > Export.",
  load: () => notepadExport("journal"),
});
