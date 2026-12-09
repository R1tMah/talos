import { longTermExport, longTermText } from "../screenExports";
import { loadSeasons } from "../seasonsData";
import { defineExport } from "./defineExport";
import { must } from "./must";

export const longterm = defineExport({
  key: "longterm", label: "Long Term", group: "Once in a while", order: "oldest season first", archive: "longterm",
  load: async () => {
    const seasons = must(await loadSeasons());
    return { table: longTermExport(seasons), text: longTermText(seasons) };
  },
});
