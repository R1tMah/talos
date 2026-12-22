import { loadBetaData } from "../betaCandidatesData";
import { betaCandidatesExport } from "../betaCandidatesExport";
import { defineExport } from "./defineExport";
import { must } from "./must";

export const beta_candidates = defineExport({
  key: "beta_candidates",
  label: "Beta candidates",
  group: "Settings",
  order: "newest first",
  ownerOnly: true,
  load: async () => {
    const { candidates, entries } = must(await loadBetaData());
    return { table: betaCandidatesExport(candidates, entries) };
  },
});
