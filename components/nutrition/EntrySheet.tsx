"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { Stepper } from "@/components/ui";
import { fmtNum } from "@/lib/date";
import { entryDetails } from "@/lib/nutrition/entryDetails";
import { grams } from "@/lib/nutrition/grams";
import type { LogEntry } from "@/lib/nutritionData";

/**
 * An opened food log entry. An entry logged in portions gets a servings stepper right here,
 * so changing how much you had doesn't take a second form.
 */
export function EntrySheet({
  row, title, showMacros, onClose, onSavePortions, onEdit, onSaveForReuse, onDelete,
}: {
  row: LogEntry;
  title: string;
  showMacros: boolean;
  onClose: () => void;
  onSavePortions: (portions: number) => void;
  onEdit: () => void;
  onSaveForReuse?: () => void;
  onDelete: () => void;
}) {
  const [portions, setPortions] = useState(row.portions ?? 0);
  const before = row.portions;
  const changed = before != null && portions !== before;
  // Preview only: set_food_portions scales the stored macros by the same factor.
  const k = before ? portions / before : 1;
  const macros = [
    `${fmtNum(Math.round(row.cal * k))} kcal`,
    `${grams(Math.round(row.p * k * 10) / 10)} g protein`,
    row.carbs != null && `${grams(Math.round(row.carbs * k * 10) / 10)} g carbs`,
    row.fat != null && `${grams(Math.round(row.fat * k * 10) / 10)} g fat`,
  ].filter(Boolean).join(" · ");

  return (
    <Sheet title={title} onClose={onClose}>
      <p className="sheet-intro">{entryDetails(row)}</p>
      {before != null && (
        <div className="totals-line">
          <span className="label">Servings ({row.unit ?? "serving"})</span>
          <Stepper
            editable
            min={0.1}
            label="servings"
            value={portions}
            // Gram-sized portions (150 g) need bigger steps than servings (1.5).
            step={before >= 20 ? 10 : 0.5}
            onChange={setPortions}
          />
        </div>
      )}
      {(showMacros || changed) && <p className="num">{macros}</p>}
      {changed && (
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={() => setPortions(before)}>Reset</button>
          <button type="button" className="btn btn-primary" onClick={() => onSavePortions(portions)}>Save</button>
        </div>
      )}
      <div className="nl-entry-actions">
        <button type="button" className="btn" autoFocus={before == null} onClick={onEdit}>
          {before == null ? "Edit entry" : "Change date"}
        </button>
        {onSaveForReuse && <button type="button" className="btn" onClick={onSaveForReuse}>Save for reuse</button>}
        <button type="button" className="btn" onClick={onDelete}>Delete entry</button>
      </div>
    </Sheet>
  );
}
