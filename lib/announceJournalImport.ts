"use client";

import { dataChanged, revertAll, showToast } from "./undo";

const count = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "entry" : "entries"}`;

/** "Imported 42 entries into Dreams · Undo": the one Undo removes every entry the import added. */
export function announceJournalImport(r: { inserted: number; actionIds: readonly string[] }, journal: string) {
  dataChanged();
  if (!r.actionIds.length) return showToast({ text: `Nothing imported: those entries were already in ${journal}.` });
  const ids = [...r.actionIds].reverse();
  showToast({
    text: `Imported ${count(r.inserted)} into ${journal}`,
    action: { label: "Undo", run: () => void revertAll(ids, ids[0], `import of ${count(r.inserted)}`) },
  });
}
