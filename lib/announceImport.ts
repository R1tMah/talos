"use client";

import { revertAll, showToast } from "./undo";

const count = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "application" : "applications"}`;

/**
 * The toast after an import: "Imported 142 applications · Undo". The one Undo reverts every
 * row the import wrote, all or none, newest first.
 */
export function announceImport(r: { inserted: number; replaced: number; actionIds: readonly string[] }) {
  if (!r.actionIds.length) return showToast({ text: "Nothing imported: those applications were already there." });
  const ids = [...r.actionIds].reverse();
  const what = `import of ${count(r.inserted + r.replaced)}`;
  showToast({
    text: `Imported ${count(r.inserted)}${r.replaced ? `, replaced ${r.replaced.toLocaleString("en-US")}` : ""}`,
    action: { label: "Undo", run: () => void revertAll(ids, ids[0], what) },
  });
}
