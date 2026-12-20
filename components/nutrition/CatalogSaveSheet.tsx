"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { Stepper } from "@/components/ui";
import type { Meal } from "@/lib/nutritionData";

/**
 * Keeps a reviewed catalog food without logging it: in my foods, or also as an ingredient of a
 * saved meal. Closing goes back to the review with what was typed there.
 */
export function CatalogSaveSheet({
  name, meals, onSave, onAddToMeal, onClose,
}: {
  name: string;
  meals: Meal[];
  onSave: () => void;
  onAddToMeal: (mealId: string, servings: number) => void;
  onClose: () => void;
}) {
  const [mealId, setMealId] = useState(meals[0]?.id ?? "");
  const [servings, setServings] = useState(1);
  return (
    <Sheet title="Save without logging" onClose={onClose}>
      <p className="sheet-intro">{name}</p>
      <button type="button" className="btn btn-primary" onClick={onSave}>
        Save to my foods
      </button>
      <div className="section-title" style={{ margin: "var(--s-4) 0 var(--s-1)" }}>
        <span className="label">Add to a meal</span>
      </div>
      {meals.length ? (
        <>
          <div className="form">
            <label className="field full">
              <span className="label">Saved meal</span>
              <select className="input" value={mealId} onChange={(e) => setMealId(e.target.value)}>
                {meals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span className="label">Servings per portion</span>
              <Stepper label="servings" value={servings} min={0.5} step={0.5} onChange={setServings} />
            </div>
          </div>
          <p className="faint" style={{ fontSize: "var(--t-sm)" }}>
            Saves it to your foods too. The meal&apos;s own totals don&apos;t change.
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={() => onAddToMeal(mealId, servings)}>
              Add to meal
            </button>
          </div>
        </>
      ) : (
        <p className="faint" style={{ fontSize: "var(--t-sm)" }}>
          No saved meals yet.
        </p>
      )}
    </Sheet>
  );
}
