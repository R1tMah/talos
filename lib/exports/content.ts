import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const content = defineExport({
  key: "content", label: "Content", group: "Journals", order: "newest first", ownerOnly: true,
  settingsOnly: "Retired built-in journal; historical notes stay exportable from Settings > Export.",
  load: () => notepadExport("content"),
});
