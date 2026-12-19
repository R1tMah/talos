"use client";

import { NutritionTargetsPanel } from "@/components/health/NutritionTargetsPanel";

/** Nutrition's daily targets on a card of their own, with no weight direction. */
export function TargetsStep({ onDone }: { onDone: () => void }) {
  return (
    <section className="card ob-card">
      <h2>Your daily targets</h2>
      <NutritionTargetsPanel direction={null} pace={null} onDone={onDone} />
    </section>
  );
}
