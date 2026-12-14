import { longTermExport, longTermText } from "../screenExports";
import { loadSeasons } from "../seasonsData";
import { defineExport } from "./defineExport";
import { must } from "./must";

export const longterm = defineExport({
  key: "longterm", label: "Seasons", group: "Once in a while", order: "oldest season first",
  load: async () => {
    const seasons = must(await loadSeasons());
    return { table: longTermExport(seasons), text: longTermText(seasons) };
  },
});
