"use client";

import { useRef } from "react";
import type { NutritionTab } from "@/lib/nutrition/nutritionHref";
import { tabKeyTarget } from "@/lib/onboarding/tabKeyTarget";

const TABS: { id: NutritionTab; label: string }[] = [
  { id: "log", label: "Food log" },
  { id: "library", label: "Food library" },
  { id: "trends", label: "Trends" },
];

/** Nutrition's three tabs, as an ARIA tablist (the pattern of onboarding's SideTabs): arrows move between them. */
export function NutritionTabs({ value, onChange }: { value: NutritionTab; onChange: (to: NutritionTab) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className="seg nutrition-tabs" role="tablist" aria-label="Nutrition">
      {TABS.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="tab"
          id={`nutrition-${t.id}-tab`}
          aria-selected={t.id === value}
          aria-controls={`nutrition-${t.id}-panel`}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(event) => {
            const to = tabKeyTarget(event.key, i, TABS.length);
            if (to === null) return;
            event.preventDefault();
            refs.current[to]?.focus();
            onChange(TABS[to].id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
