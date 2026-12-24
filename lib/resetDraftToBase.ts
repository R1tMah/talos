import { draftFromBase, type BuilderBank, type BuilderTemplate, type Draft } from "./resumeBuilder";

/** Reset to base: the base as a fresh draft, plus the draft it replaces, kept for Undo (drafts are local, so nothing else can bring it back). */
export function resetDraftToBase(current: Draft, template: BuilderTemplate, bank: BuilderBank, now = new Date()): { draft: Draft; previous: Draft } {
  return { draft: draftFromBase(template, bank, now), previous: current };
}
