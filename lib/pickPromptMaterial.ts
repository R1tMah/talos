/** What's remembered on this device when the last choice was a resume saved for the job. */
export const SAVED_CHOICE = "@saved";

/**
 * Copy as prompt's resume when the user hasn't picked one on this screen: the last choice on this
 * device (a base by name, or "the newest resume saved for this job"), else the first base, else
 * the newest saved one. Values are "base:<id>" or "saved:<id>"; null when there's nothing to use.
 */
export function pickPromptMaterial(bases: { id: string; name: string }[], saved: { id: string }[], remembered: string | null): string | null {
  if (remembered === SAVED_CHOICE && saved[0]) return `saved:${saved[0].id}`;
  const base = bases.find((b) => b.name === remembered) ?? bases[0];
  if (base) return `base:${base.id}`;
  return saved[0] ? `saved:${saved[0].id}` : null;
}
