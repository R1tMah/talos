"use client";

import { useState } from "react";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import { addFoodKey } from "@/lib/nutrition/addFoodKey";
import { AddFoodRow } from "./AddFoodRow";
import styles from "./AddFoodSheet.module.css";

/**
 * A catalog search's foods, the first 5 and then the rest behind See more. Give it a `key` per
 * query, so a new search starts collapsed again.
 */
export function CatalogResultList({ foods, choosing, onPick }: {
  foods: CatalogFood[];
  choosing: CatalogFood["id"] | null;
  onPick: (food: CatalogFood) => void;
}) {
  const [all, setAll] = useState(false);
  if (!foods.length) return null;
  return (
    <>
      <ul className={`card ${styles.list}`}>
        {(all ? foods : foods.slice(0, 5)).map((food) => {
          const item = { kind: "catalog" as const, food };
          return <AddFoodRow key={addFoodKey(item)} item={item} onPick={() => onPick(food)} loading={choosing === food.id} disabled={choosing != null} />;
        })}
      </ul>
      {!all && foods.length > 5 && (
        <button type="button" className="btn btn-block" data-add-food-option onClick={() => setAll(true)}>See more</button>
      )}
    </>
  );
}
