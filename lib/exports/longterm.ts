import { logicalToday } from "../date";
import { longTermExport, longTermText } from "../screenExports";
import { loadSeasons } from "../seasonsData";
import { defineExport } from "./defineExport";
import { loadJournalExportRows } from "./loadJournalExportRows";
import { assertUnlocked } from "../privateJournals/assertUnlocked";
import { must } from "./must";
import { seasonJournalRows } from "./seasonJournalRows";

export const longterm = defineExport({
  key: "longterm", label: "Seasons", group: "Once in a while",
  order: "oldest season first, each with every journal entry written between its dates",
  load: async () => {
    const [seasons, rows] = await Promise.all([loadSeasons().then(must), loadJournalExportRows()]);
    assertUnlocked(seasons.some((s) => s.planLocked || s.notes.some((n) => n.locked)));
    const journal = seasonJournalRows(seasons, rows, logicalToday());
    return { table: longTermExport(seasons, journal), text: longTermText(seasons, journal) };
  },
});
