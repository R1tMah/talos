"use client";

import { DataTable } from "@/components/DataTable";
import { itemsSummary } from "@/components/MealSheets";
import type { SheetState } from "@/components/NutritionScreen";
import { Segmented, SectionTitle } from "@/components/ui";
import { grams } from "@/lib/nutrition/grams";
import { money } from "@/lib/nutrition/money";
import type { LibraryShow } from "@/lib/nutrition/nutritionHref";
import { nutritionApi, type Food, type Meal, type WriteResult } from "@/lib/nutritionData";
import { IconPlus } from "@/components/Icons";

/** Food library: saved meals and the user's foods, together or one at a time. */
export function FoodLibraryView({
  meals, foods, show, onShow, open, run,
}: {
  meals: Meal[];
  foods: Food[];
  show: LibraryShow;
  onShow: (to: LibraryShow) => void;
  open: (s: SheetState) => void;
  run: (write: Promise<WriteResult>, ok?: string) => Promise<void>;
}) {
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const usedIn = (f: Food) => meals.filter((m) => m.items.some((i) => i.foodId === f.id)).length;
  const newButton = (label: string, s: SheetState) => (
    <button type="button" className="btn btn-sm" onClick={() => open(s)}>
      <IconPlus size={14} /> {label}
    </button>
  );
  return (
    <>
      <Segmented
        options={[
          { value: "all", label: "All" },
          { value: "meals", label: "Saved meals" },
          { value: "foods", label: "My foods" },
        ]}
        value={show}
        onChange={onShow}
      />

      {show !== "foods" && (
        <>
          <SectionTitle right={newButton("New meal", { kind: "meal" })}>Saved meals</SectionTitle>
          <DataTable
            rows={meals}
            empty="No saved meals."
            onAdd={() => open({ kind: "meal" })}
            onRowClick={(r) => open({ kind: "mealHub", meal: r })}
            onDelete={(r) => run(nutritionApi.removeMeal(r.id))}
            columns={[
              {
                key: "name", label: "Meal", width: "1fr",
                render: (r) => (
                  <>
                    <div className="cell-main">{r.name}</div>
                    <div className="cell-sub">
                      per {r.unit}
                      {r.spend ? ` · + ${r.spend.name}${r.spend.amount != null ? ` ${money(r.spend.amount)}` : ""}` : r.price != null && ` · ${money(r.price)}`}
                      {r.aliases.length > 0 && ` · ${r.aliases.join(", ")}`}
                    </div>
                    {r.items.length > 0 && <div className="ing-summary">{itemsSummary(r.items, foodById)}</div>}
                  </>
                ),
              },
              { key: "cal", label: "kcal", width: "44px", align: "right", render: (r) => r.cal },
              { key: "p", label: "Protein", width: "60px", align: "right", render: (r) => <span className="muted">{grams(r.p)} g</span> },
              {
                key: "log", label: "", width: "52px", align: "right",
                render: (r) => (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      open({ kind: "logMeal", meal: r });
                    }}
                  >
                    Log
                  </button>
                ),
              },
            ]}
          />
        </>
      )}

      {show !== "meals" && (
        <>
          <SectionTitle right={newButton("New food", { kind: "food" })}>My foods</SectionTitle>
          <DataTable
            rows={foods}
            empty="No foods."
            onAdd={() => open({ kind: "food" })}
            onRowClick={(r) => open({ kind: "food", row: r })}
            onDelete={(r) => run(nutritionApi.removeFood(r.id))}
            columns={[
              {
                key: "name", label: "Food", width: "1fr",
                render: (r) => {
                  const n = usedIn(r);
                  return (
                    <>
                      <div className="cell-main">{r.name}</div>
                      <div className="cell-sub">
                        per {grams(r.amount)} {r.unit}
                        {n > 0 && ` · in ${n} meal${n === 1 ? "" : "s"}`}
                      </div>
                    </>
                  );
                },
              },
              { key: "cal", label: "kcal", width: "44px", align: "right", render: (r) => r.cal },
              { key: "p", label: "Protein", width: "60px", align: "right", render: (r) => <span className="muted">{grams(r.p)} g</span> },
              {
                key: "log", label: "", width: "52px", align: "right",
                render: (r) => (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      open({ kind: "logFood", food: r });
                    }}
                  >
                    Log
                  </button>
                ),
              },
            ]}
          />
        </>
      )}
    </>
  );
}
