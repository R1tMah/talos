"use client";

import { fmtNum } from "@/lib/date";
import { entrySourceLabel } from "@/lib/nutrition/entrySourceLabel";
import { grams } from "@/lib/nutrition/grams";
import { portionText } from "@/lib/nutrition/portionText";
import type { LogEntry } from "@/lib/nutritionData";

/** One logged entry: tap to open it (details), or open entry actions beside it. */
export function FoodLogRow({ entry, onOpen, onOptions }: { entry: LogEntry; onOpen: () => void; onOptions: () => void }) {
  const portion = portionText(entry);
  return (
    <li className="nl-row">
      <button type="button" className="nl-row-main" aria-haspopup="dialog" onClick={onOpen}>
        <span className="nl-row-text">
          <span className="nl-row-name">{entry.name}</span>
          <span className="nl-row-sub">{[portion, entrySourceLabel(entry)].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="nl-row-nums num">
          <span>{fmtNum(entry.cal)} kcal</span>
          <span className="nl-row-sub">{grams(entry.p)} g protein</span>
          {entry.carbs != null && <span className="nl-row-sub">{grams(entry.carbs)} g carbs</span>}
          {entry.fat != null && <span className="nl-row-sub">{grams(entry.fat)} g fat</span>}
        </span>
      </button>
      <button type="button" className="icon-btn nl-row-options" aria-label={`Options for ${entry.name}`} aria-haspopup="dialog" onClick={onOptions}>
        <span aria-hidden="true">⋯</span>
      </button>
    </li>
  );
}
