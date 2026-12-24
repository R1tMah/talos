import type { PromptMaterial } from "./buildPrompt";
import { fmtDay, toISO } from "./date";
import type { SavedResumeText } from "./loadSavedResumeTexts";
import type { BaseResume } from "./resumeData";

/** Every resume Copy as prompt can use for one job, as its picker lists them: bases, then the job's saved ones, newest first. */
export function promptMaterials(bases: BaseResume[], saved: SavedResumeText[]): (PromptMaterial & { value: string })[] {
  const at = (iso: string) => {
    const d = new Date(iso);
    return `${fmtDay(toISO(d))}, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  };
  return [
    ...bases.map((b) => ({ value: `base:${b.id}`, kind: "base" as const, label: `${b.name} base resume`, text: b.text })),
    ...saved.map((r) => ({ value: `saved:${r.id}`, kind: "saved" as const, label: `Resume saved for this job (${at(r.created)})`, text: r.text })),
  ];
}
