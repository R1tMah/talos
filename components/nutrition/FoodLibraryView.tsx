"use client";

import { useState, type ReactNode } from "react";
import type { SheetState } from "@/components/NutritionScreen";
import { IconPlus } from "@/components/Icons";
import { Segmented, SectionTitle } from "@/components/ui";
import { libraryNote } from "@/lib/nutrition/libraryNote";
import { matchesLibrarySearch } from "@/lib/nutrition/matchesLibrarySearch";
import type { LibraryShow } from "@/lib/nutrition/nutritionHref";
import { recentLibraryItems, type LibraryItem } from "@/lib/nutrition/recentLibraryItems";
import type { useRecentFoodLog } from "@/lib/nutrition/useRecentFoodLog";
import type { Food, Meal } from "@/lib/nutritionData";
import { LibraryRow } from "./LibraryRow";
import styles from "./FoodLibraryView.module.css";

/**
 * Food library: saved meals and the user's foods, searchable, together or one kind at a time,
 * plus the ones logged lately. Meals and foods stay separate records; only the rows look alike.
 */
export function FoodLibraryView({
  meals, foods, recent, show, onShow, open,
}: {
  meals: Meal[];
  foods: Food[];
  /** The shell's recent log read. */
  recent: ReturnType<typeof useRecentFoodLog>;
  show: LibraryShow;
  onShow: (to: LibraryShow) => void;
  open: (s: SheetState) => void;
}) {
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const hit = (x: { name: string; aliases: string[] }) => matchesLibrarySearch(x, query);
  const mealItems: LibraryItem[] = meals.filter(hit).map((meal) => ({ kind: "meal", meal }));
  const foodItems: LibraryItem[] = foods.filter(hit).map((food) => ({ kind: "food", food }));
  const recentItems = recent.links && recentLibraryItems(recent.links, meals, foods, 20).filter((r) => hit(r.kind === "meal" ? r.meal : r.food));

  const newMeal = () => open({ kind: "meal" });
  const newFood = () => open({ kind: "food" });
  const newButton = (label: string, onClick: () => void) => (
    <button type="button" className="btn btn-sm" onClick={onClick}>
      <IconPlus size={14} /> {label}
    </button>
  );
  const rows = (items: LibraryItem[], label: string) => (
    <ul className={`card ${styles.list}`} aria-label={label}>
      {items.map((item) => (
        <LibraryRow
          key={item.kind === "meal" ? `m:${item.meal.id}` : `f:${item.food.id}`}
          item={item}
          note={libraryNote(item, meals)}
          onOpen={() => open(item.kind === "meal" ? { kind: "mealHub", meal: item.meal } : { kind: "food", row: item.food })}
          onLog={() => open(item.kind === "meal" ? { kind: "logMeal", meal: item.meal } : { kind: "logFood", food: item.food })}
        />
      ))}
    </ul>
  );
  const empty = (text: string, actions: ReactNode) => (
    <div className={`card ${styles.empty}`}>
      <span>{text}</span>
      <span className={styles.emptyActions}>{actions}</span>
    </div>
  );
  const clearButton = (
    <button type="button" className="btn btn-sm" onClick={() => setQuery("")}>
      Clear search
    </button>
  );
  const noMatches = empty(`Nothing matches "${query.trim()}".`, clearButton);

  const recentSection = () => {
    if (recent.failed && !recentItems)
      return (
        <p role="alert" className={`card ${styles.status}`}>
          Couldn&apos;t load recent items.{" "}
          <button type="button" className="btn btn-sm" onClick={() => void recent.reload()}>
            Retry
          </button>
        </p>
      );
    if (!recentItems) return <p className={`card ${styles.status}`}>Loading recent items…</p>;
    if (recentItems.length) return rows(recentItems, `Recently logged, ${recentItems.length}`);
    if (searching) return noMatches;
    return empty("Saved meals and foods you log show up here, most recent first.", null);
  };

  const mealsSection = (titled: boolean) => (
    <>
      {titled && <SectionTitle right={newButton("New meal", newMeal)}>Saved meals</SectionTitle>}
      {mealItems.length
        ? rows(mealItems, `Saved meals, ${mealItems.length}`)
        : searching ? noMatches
        : empty("No saved meals yet. Save a meal you eat often to log it in one tap.", newButton("New meal", newMeal))}
    </>
  );
  const foodsSection = (titled: boolean) => (
    <>
      {titled && <SectionTitle right={newButton("New food", newFood)}>My foods</SectionTitle>}
      {foodItems.length
        ? rows(foodItems, `My foods, ${foodItems.length}`)
        : searching ? noMatches
        : empty("No foods yet. Save a food to log it by the serving, or to build meals from.", newButton("New food", newFood))}
    </>
  );

  const allEmpty = meals.length === 0 && foods.length === 0;
  const recentShortcut = show === "all" && !searching && recentItems && recentItems.length > 0 ? recentItems.slice(0, 3) : null;

  return (
    <>
      <input
        type="search"
        className={`input ${styles.search}`}
        placeholder="Search meals and foods"
        aria-label="Search saved meals and foods"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setQuery("")}
      />
      <Segmented
        options={[
          { value: "all", label: "All" },
          { value: "meals", label: "Saved meals" },
          { value: "foods", label: "My foods" },
          { value: "recent", label: "Recent" },
        ]}
        value={show}
        onChange={onShow}
        scrollable
      />

      {show === "all" &&
        (allEmpty ? (
          empty("Nothing saved yet. Save meals you eat often, or foods to log by the serving.", <>{newButton("New meal", newMeal)}{newButton("New food", newFood)}</>)
        ) : searching && mealItems.length === 0 && foodItems.length === 0 ? (
          noMatches
        ) : (
          <>
            {recentShortcut && (
              <>
                <SectionTitle
                  right={
                    <button type="button" className="btn btn-sm" onClick={() => onShow("recent")}>
                      All recent
                    </button>
                  }
                >
                  Recently logged
                </SectionTitle>
                {rows(recentShortcut, "Recently logged")}
              </>
            )}
            {(!searching || mealItems.length > 0) && mealsSection(true)}
            {(!searching || foodItems.length > 0) && foodsSection(true)}
          </>
        ))}
      {show === "meals" && mealsSection(true)}
      {show === "foods" && foodsSection(true)}
      {show === "recent" && (
        <>
          <SectionTitle>Recently logged</SectionTitle>
          {recentSection()}
        </>
      )}
    </>
  );
}
