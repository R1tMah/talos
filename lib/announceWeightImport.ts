"use client";

import { dataChanged, revertAll, showToast } from "./undo";
import type { WeighInImportResult } from "./importWeighIns";

const count = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "weigh-in" : "weigh-ins"}`;

/** "Imported 142 weigh-ins · Undo": the one Undo takes back every row the import wrote. */
export function announceWeightImport(r: WeighInImportResult) {
  dataChanged();
  if (!r.actionIds.length) return showToast({ text: "Nothing was imported.", tone: "error" });
  const ids = [...r.actionIds].reverse();
  const text = `Imported ${count(r.added)}${r.replaced ? `, updated ${r.replaced.toLocaleString("en-US")}` : ""}${r.failed ? `. ${r.failed.toLocaleString("en-US")} failed` : ""}`;
  showToast({
    text,
    tone: r.failed ? "error" : undefined,
    action: { label: "Undo", run: () => void revertAll(ids, ids[0], `import of ${count(r.added + r.replaced)}`) },
  });
}
