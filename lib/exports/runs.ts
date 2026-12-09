import { loadRuns } from "../runsData";
import { runsExport } from "../screenExports";
import { defineExport } from "./defineExport";
import { must } from "./must";

export const runs = defineExport({
  key: "runs", label: "Runs", group: "Runs", order: "newest first", archive: "runs",
  load: async () => ({ table: runsExport(must(await loadRuns())) }),
});
