"use client";

import type { JournalCategory } from "@/lib/JournalCategory";
import type { CustomJournal } from "@/lib/journals";
import { GroupIcon } from "./GroupIcon";
import { NewCategoryChip } from "./NewCategoryChip";
import styles from "./CategoryChips.module.css";

/** A wrapping row of category chips, the selected one pressed, ending in "+ New". */
export function CategoryChips({ label, categories, selected, journals, disabled, onPick, onCreated }: {
  label: string;
  categories: readonly JournalCategory[];
  selected: string | null;
  journals: readonly CustomJournal[] | null;
  disabled?: boolean;
  onPick: (category: JournalCategory) => void;
  onCreated: (saved: CustomJournal) => void;
}) {
  return (
    <div role="group" aria-label={label} className={styles.row}>
      {categories.map((category) => (
        <button key={category.key} type="button" className={`tab-chip ${styles.chip}`} aria-pressed={category.key === selected}
          disabled={disabled} onClick={() => onPick(category)}>
          {category.icon && <GroupIcon name={category.icon} size={14} />}
          {category.label}
        </button>
      ))}
      <NewCategoryChip existing={journals} disabled={disabled} onCreated={onCreated} />
    </div>
  );
}
