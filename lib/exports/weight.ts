import { weightExport } from "../screenExports";
import { loadWeightData, weightLogOf } from "../weightData";
import { weightLogText } from "../weightLog";
import { defineExport } from "./defineExport";
import { lifts } from "./lifts";
import { must } from "./must";

export const weight = defineExport({
  key: "weight", label: "Weight", group: "Weight", order: "oldest first", addon: lifts, archive: "weight",
  load: async () => {
    const log = weightLogOf(must(await loadWeightData()));
    return { table: weightExport(log), text: weightLogText(log) };
  },
});
