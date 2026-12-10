import { FLAGS } from "@/lib/flags";
import { ARCHIVABLE } from "@/lib/tabs";

/**
 * The tabs a season goal can point at, with their labels: Weight and Nutrition (always on),
 * Lifts with the workout flag, and every tab that can be archived.
 */
export const GOAL_TABS: { key: string; label: string }[] = [
  { key: "weight", label: "Weight" },
  { key: "nutrition", label: "Nutrition" },
  ...(FLAGS.workout ? [{ key: "lifts", label: "Lifts" }] : []),
  ...ARCHIVABLE.map(({ key, label }) => ({ key, label })),
];
