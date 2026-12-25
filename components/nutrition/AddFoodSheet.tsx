"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Sheet } from "@/components/FormSheet";
import { IconCamera } from "@/components/Icons";
import { LabelCameraInput } from "@/components/LabelCameraInput";
import { Segmented } from "@/components/ui";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import { useCatalogSearch } from "@/lib/foodCatalog/useCatalogSearch";
import type { AddFoodItem } from "@/lib/nutrition/AddFoodItem";
import { addFoodKey } from "@/lib/nutrition/addFoodKey";
import { addFoodSearch } from "@/lib/nutrition/addFoodSearch";
import { addFoodSuggestions } from "@/lib/nutrition/addFoodSuggestions";
import type { RecentLibraryItem } from "@/lib/nutrition/recentLibraryItems";
import type { RecentOneOff } from "@/lib/nutrition/recentOneOffs";
import type { Food, Meal } from "@/lib/nutritionData";
import { AddFoodRow } from "./AddFoodRow";
import { CatalogResultList } from "./CatalogResultList";
import { CatalogSkeleton } from "./CatalogSkeleton";
import styles from "./AddFoodSheet.module.css";

/**
 * Add food: one search over the user's foods, saved meals and one-offs logged before, plus the
 * USDA catalog, with recent and frequent items before anything is typed. Picking hands the item
 * to the shell, which opens its quantity sheet. Enter manually and Scan nutrition label stay in reach.
 */
export function AddFoodSheet({
  foods, meals, library, oneOffs, canScan, onPick, onManual, onScan, onClose,
}: {
  foods: Food[];
  meals: Meal[];
  /** recentLibraryItems over the recent log read, every item. */
  library: RecentLibraryItem[];
  oneOffs: RecentOneOff[];
  canScan: boolean;
  onPick: (item: AddFoodItem) => void;
  onManual: () => void;
  onScan: (file: File) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"branded" | "generic">("generic");
  const [choosing, setChoosing] = useState<CatalogFood["id"] | null>(null);
  const catalog = useCatalogSearch();
  const { search, reset, remembers } = catalog;
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const q = query.trim();

  // On a phone the keyboard would cover the suggestions, so focus waits for a tap there.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, []);

  // USDA after a pause in typing, so a word costs one search, not one per letter (24 a minute).
  useEffect(() => {
    if (q.length < 2) return void reset();
    if (remembers(q, type)) return void search(q, type);
    const t = setTimeout(() => void search(q, type), 450);
    return () => clearTimeout(t);
  }, [q, type, search, reset, remembers]);

  const suggestions = addFoodSuggestions(library, oneOffs, 8);
  const mine = addFoodSearch(q, foods, meals, library, oneOffs, 12);

  const pick = async (item: AddFoodItem) => {
    if (item.kind !== "catalog") return onPick(item);
    if (choosing != null) return;
    setChoosing(item.food.id);
    const food = await catalog.detail(item.food);
    setChoosing(null);
    onPick({ kind: "catalog", food });
  };

  const options = () => [input.current, ...(list.current?.querySelectorAll<HTMLButtonElement>("[data-add-food-option]:not(:disabled)") ?? [])].filter(Boolean) as HTMLElement[];
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = options();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = all[Math.min(all.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) (e.preventDefault(), next.focus());
  };

  const section = (title: string, items: AddFoodItem[]) =>
    items.length > 0 && (
      <section aria-label={title}>
        <h3 className={styles.heading}>{title}</h3>
        <ul className={`card ${styles.list}`}>
          {items.map((item) => (
            <AddFoodRow
              key={addFoodKey(item)}
              item={item}
              onPick={() => void pick(item)}
              loading={item.kind === "catalog" && choosing === item.food.id}
              disabled={choosing != null}
            />
          ))}
        </ul>
      </section>
    );

  // Loading, or in the typing pause before the search starts.
  const searching = q.length >= 2 && (catalog.state.status === "loading" || catalog.state.status === "idle");
  const noSuggestions = !suggestions.frequent.length && !suggestions.recent.length;
  return (
    <Sheet title="Add food" onClose={onClose}>
      <div className={styles.body} onKeyDown={onKeyDown}>
        <input
          ref={input}
          className="input"
          type="search"
          enterKeyHint="search"
          aria-label="Search foods"
          placeholder="Search your foods, meals and USDA"
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            options()[1]?.click();
          }}
        />
        <div className={styles.shortcuts}>
          <button type="button" className="btn" onClick={onManual}>Enter manually</button>
          {canScan && (
            <LabelCameraInput className="btn" label="Scan a nutrition label" onPhoto={onScan}>
              <IconCamera size={18} /> Scan nutrition label
            </LabelCameraInput>
          )}
        </div>

        <div ref={list} className={styles.results}>
          {!q && (noSuggestions ? (
            <>
              {section("Saved meals", meals.map((meal) => ({ kind: "meal", meal })))}
              {section("My foods", foods.map((food) => ({ kind: "food", food })))}
              {!meals.length && !foods.length && (
                <p className={styles.note}>Search the USDA catalog, or enter a food manually.</p>
              )}
            </>
          ) : (
            <>
              {section("Frequent", suggestions.frequent)}
              {section("Recent", suggestions.recent)}
            </>
          ))}

          {q && (
            <>
              {mine.length ? section("Your foods and meals", mine) : <p className={styles.note}>Nothing in your foods, meals or recent entries matches.</p>}
              <section aria-label="USDA catalog" className={styles.catalog}>
                <div className={styles.catalogHead}>
                  <h3 className={styles.heading}>USDA catalog</h3>
                  <Segmented
                    options={[{ value: "branded", label: "Branded" }, { value: "generic", label: "Generic" }]}
                    value={type}
                    onChange={setType}
                  />
                </div>
                <p className={styles.note} role="status">
                  {q.length < 2 ? "Type at least 2 letters to search USDA."
                    : searching ? <span className="visually-hidden">Searching USDA…</span>
                    : catalog.state.status === "error" ? catalog.state.message
                    : catalog.state.status === "done" && !catalog.state.foods.length ? "No USDA matches. Try other words, or enter it manually."
                    : ""}
                </p>
                {searching && <CatalogSkeleton />}
                {catalog.state.status === "done" && (
                  <CatalogResultList
                    key={catalog.state.key}
                    foods={catalog.state.foods}
                    choosing={choosing}
                    onPick={(food) => void pick({ kind: "catalog", food })}
                  />
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}
