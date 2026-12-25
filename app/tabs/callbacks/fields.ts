import type { Field } from "@/components/FormSheet";
import type { CallbackInput } from "@/lib/callbacksData";

/**
 * A callback's own fields. `kinds`: eventKindChoices of what the user has used. `withDate` false
 * once it's an event with a saved time: its day then changes only by Reschedule, which keeps the
 * history, the time and the reminder in step.
 */
export const callbackFields = (kinds: string[], withDate = true): Field[] => [
  { name: "company", label: "Company", full: true },
  { name: "kind", label: "Type", type: "select", options: kinds },
  ...(withDate ? [{ name: "date", label: "Date", type: "date" as const }] : []),
  { name: "score", label: "Score", placeholder: "Optional" },
  { name: "outcome", label: "Outcome", placeholder: "e.g. Rejected, Advanced" },
];

export function validateCallback(v: Record<string, unknown>) {
  if (!String(v.company ?? "").trim()) return "Company is required.";
  if (!v.kind) return "Type is required.";
  return null;
}

/** Empty fields stay empty (null), never defaulted. */
export const callbackOf = (v: Record<string, unknown>): CallbackInput => ({
  date: (v.date as string) || null,
  company: String(v.company).trim(),
  kind: v.kind as string,
  score: String(v.score ?? "").trim() || null,
  outcome: String(v.outcome ?? "").trim() || null,
});
