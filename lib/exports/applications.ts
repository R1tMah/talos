import { loadApplications, loadJobDescriptions } from "../applicationsData";
import { applicationsExport } from "../screenExports";
import { defineExport } from "./defineExport";
import { must } from "./must";

/** Job descriptions are long and private: they're read only when the switch is on. */
export const applications = defineExport({
  key: "applications", label: "Applications", group: "Recruiting", order: "newest first", archive: "applications",
  option: "job descriptions",
  load: async ({ option }) => {
    const [rows, jds] = await Promise.all([loadApplications(), option ? loadJobDescriptions() : undefined]);
    return { table: applicationsExport(must(rows), jds === undefined ? undefined : must(jds)) };
  },
});
