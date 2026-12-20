"use client";

import type { AddFoodItem } from "@/lib/nutrition/AddFoodItem";
import { addFoodDetail } from "@/lib/nutrition/addFoodDetail";
import { addFoodTag } from "@/lib/nutrition/addFoodTag";
import styles from "./AddFoodSheet.module.css";

/** One Add food result: a 44px button with the name, its serving and values, and where it comes from. */
export function AddFoodRow({ item, onPick, loading, disabled }: { item: AddFoodItem; onPick: () => void; loading?: boolean; disabled?: boolean }) {
  const name = item.kind === "food" ? item.food.name : item.kind === "meal" ? item.meal.name : item.kind === "entry" ? item.entry.name : item.food.name;
  const tag = addFoodTag(item);
  return (
    <li>
      <button type="button" className={styles.row} data-add-food-option onClick={onPick} disabled={disabled} aria-busy={loading || undefined}>
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          <span className={styles.detail}>{loading ? "Loading…" : addFoodDetail(item)}</span>
        </span>
        <span className={`tag ${item.kind === "catalog" && item.food.source === "USDA FoodData Central" ? "tag-outline" : ""} ${styles.tag}`}>{tag}</span>
      </button>
    </li>
  );
}
