import { loadFinances } from "../financesData";
import { financesExport } from "../screenExports";
import { defineExport } from "./defineExport";
import { must } from "./must";

export const finances = defineExport({
  key: "finances", label: "Finances", group: "Finances", order: "newest first", flag: "finances",
  load: async () => ({ table: financesExport(must(await loadFinances()).transactions) }),
});
