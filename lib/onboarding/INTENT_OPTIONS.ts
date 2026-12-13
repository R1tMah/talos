import type { Intent } from "./types";

/**
 * "What brings you here?", in the screen's order. `tabs` are what each answer turns on:
 * Weight, Nutrition, Lifts and Reminders are always on (they aren't in ARCHIVABLE), so on the
 * tab step only the others show as picked. The keys are stored (onboarding.intents) and read
 * by the season step's placeholders: don't rename them.
 */
export const INTENT_OPTIONS: readonly { key: Intent; label: string; tabs: readonly string[] }[] = [
  { key: "shape", label: "Get in shape", tabs: ["weight", "nutrition", "lifts"] },
  { key: "job", label: "Get a job", tabs: ["applications", "callbacks", "leetcode"] },
  { key: "journal", label: "Reflect and journal", tabs: ["personal", "journal"] },
  { key: "habits", label: "Build habits and routines", tabs: ["reminders"] },
  { key: "other", label: "Something else", tabs: [] },
];
