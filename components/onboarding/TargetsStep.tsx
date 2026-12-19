"use client";

import { NutritionTargetsPanel } from "@/components/health/NutritionTargetsPanel";

/** Onboarding's targets screen until health setup asks for a weight direction first. */
export function TargetsStep({ onDone }: { onDone: () => void }) {
  return <NutritionTargetsPanel direction={null} pace={null} onDone={onDone} />;
}
