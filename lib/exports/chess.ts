import { loadChessExport } from "../chessExportData";
import { defineExport } from "./defineExport";

export const chess = defineExport({
  key: "chess", label: "Chess", group: "Chess", order: "newest first", option: "PGN",
  load: async ({ option, progress }) => ({ table: await loadChessExport(!!option, progress) }),
});
