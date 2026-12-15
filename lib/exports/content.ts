import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const content = defineExport({
  key: "content", label: "Content", group: "Journals", order: "newest first", ownerOnly: true,
  settingsOnly: "Owner-only built-in journal; exports from Settings > Export and the owner's Journals tab.",
  load: () => notepadExport("content"),
});
