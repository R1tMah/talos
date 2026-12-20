"use client";

import { fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { libraryServingText } from "@/lib/nutrition/libraryServingText";
import type { LibraryItem } from "@/lib/nutrition/recentLibraryItems";
import styles from "./FoodLibraryView.module.css";

/**
 * One saved meal or food: tap it for its details (edit, ingredients, delete), or log it with
 * the button beside it. `note` is one short extra, such as a price or "in 2 meals".
 */
export function LibraryRow({ item, note, onOpen, onLog }: { item: LibraryItem; note?: string; onOpen: () => void; onLog: () => void }) {
  const { name, cal, p, carbs, fat } = item.kind === "meal" ? item.meal : item.food;
  const sub = [item.kind === "meal" ? "Saved meal" : "Food", libraryServingText(item), note].filter(Boolean).join(" · ");
  return (
    <li className={styles.row}>
      <button type="button" className={styles.main} onClick={onOpen}>
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          <span className={styles.sub}>{sub}</span>
        </span>
        <span className={`${styles.nums} num`}>
          <span>{fmtNum(cal)} kcal</span>
          <span className={styles.sub}>{grams(p)} g protein</span>
          {carbs != null && <span className={styles.sub}>{grams(carbs)} g carbs</span>}
          {fat != null && <span className={styles.sub}>{grams(fat)} g fat</span>}
        </span>
      </button>
      <button type="button" className={`btn ${styles.log}`} onClick={onLog} aria-label={`Log ${name}`}>
        Log
      </button>
    </li>
  );
}
