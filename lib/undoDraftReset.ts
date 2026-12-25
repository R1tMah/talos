import type { Draft } from "./resumeBuilder";

/**
 * Undo of Reset to base: the draft from before, only while the reset draft is still untouched
 * (an edit made since would be lost) and on the same base. Null when it can't be undone.
 */
export function undoDraftReset(current: Draft, reset: Pick<Draft, "templateId" | "updatedAt">, previous: Draft, now = new Date()): Draft | null {
  if (current.templateId !== reset.templateId || current.updatedAt !== reset.updatedAt || previous.templateId !== current.templateId) return null;
  return { ...previous, updatedAt: now.toISOString() };
}
