import { loadLiftSets } from "../liftoffData";
import { liftsExport } from "../screenExports";
import { defineExport } from "./defineExport";
import { must } from "./must";

export const lifts = defineExport({
  key: "lifts", label: "Lifts", group: "Weight", order: "oldest first", archive: "lifts",
  settingsOnly: "Weight's sheet exports it as its Lifts add-on; the Lifts screen has no Export of its own.",
  load: async () => ({ table: liftsExport(must(await loadLiftSets())) }),
});
