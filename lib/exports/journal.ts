import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const journal = defineExport({
  key: "journal", label: "Work Journal", group: "Journals", order: "newest first", ownerOnly: true,
  settingsOnly: "Owner-only built-in journal; exports from Settings > Export and the owner's Journals tab.",
  load: () => notepadExport("journal"),
});
