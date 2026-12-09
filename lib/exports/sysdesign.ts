import { defineExport } from "./defineExport";
import { notepadExport } from "./notepadExport";

export const sysdesign = defineExport({
  key: "sysdesign", label: "System Design Mocks", group: "Interviews", order: "newest first", archive: "sysdesign",
  load: () => notepadExport("sysdesign"),
});
