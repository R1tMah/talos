import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const talos = defineExport({
  key: "talos", label: "Talos Improvements", group: "Settings", order: "newest first", archive: "talos",
  load: () => notepadExport("talos"),
});
