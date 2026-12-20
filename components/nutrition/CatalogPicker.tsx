"use client";

import { useEffect, useState } from "react";
import { Segmented } from "@/components/ui";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import { useCatalogSearch } from "@/lib/foodCatalog/useCatalogSearch";
import { addFoodKey } from "@/lib/nutrition/addFoodKey";
import { AddFoodRow } from "./AddFoodRow";
import styles from "./AddFoodSheet.module.css";

/**
 * Searches the food catalog and hands a picked food over with USDA's package label swapped in,
 * the values Add food's review would start from. `onPick` gives back a message when it couldn't
 * use the food.
 */
export function CatalogPicker({ onPick }: { onPick: (food: CatalogFood) => Promise<string | null> }) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"branded" | "generic">("branded");
  const [choosing, setChoosing] = useState<CatalogFood["id"] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const catalog = useCatalogSearch();
  const { search, reset } = catalog;
  const q = query.trim();

  // Same pause as Add food: one search per word, not per letter.
  useEffect(() => {
    if (q.length < 2) return void reset();
    const t = setTimeout(() => void search(q, type), 450);
    return () => clearTimeout(t);
  }, [q, type, search, reset]);

  const foods = catalog.state.status === "done" ? catalog.state.foods : [];
  const pick = async (food: CatalogFood) => {
    if (choosing != null) return;
    setChoosing(food.id);
    setProblem(null);
    const out = await onPick(await catalog.detail(food));
    setChoosing(null);
    setProblem(out);
  };

  return (
    <section aria-label="Food catalog" className={styles.body} style={{ marginTop: "var(--s-3)" }}>
      <div className={styles.catalogHead}>
        <span className="label">Add from the catalog</span>
        <Segmented options={[{ value: "branded", label: "Branded" }, { value: "generic", label: "Generic" }]} value={type} onChange={setType} />
      </div>
      <input
        className="input"
        type="search"
        enterKeyHint="search"
        aria-label="Search the food catalog"
        placeholder="Search USDA"
        value={query}
        maxLength={100}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p className={styles.note} role="status">
        {catalog.state.status === "loading" ? "Searching…"
          : catalog.state.status === "error" ? catalog.state.message
          : catalog.state.status === "done" && !foods.length ? "No matches. Try other words."
          : ""}
      </p>
      {problem && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {problem}
        </p>
      )}
      {foods.length > 0 && (
        <ul className={`card ${styles.list}`}>
          {foods.map((food) => {
            const item = { kind: "catalog" as const, food };
            return (
              <AddFoodRow key={addFoodKey(item)} item={item} onPick={() => void pick(food)} loading={choosing === food.id} disabled={choosing != null} />
            );
          })}
        </ul>
      )}
    </section>
  );
}
