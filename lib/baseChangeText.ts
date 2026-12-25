import type { BaseChange } from "./baseChange";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Adds 1 entry and 3 bullets. Removes 2 bullets." for Update base's confirm. */
export function baseChangeText(c: BaseChange): string {
  const part = (entries: number, bullets: number, skills: number) =>
    [
      entries ? count(entries, "entry", "entries") : "",
      bullets ? count(bullets, "bullet", "bullets") : "",
      skills ? count(skills, "skill line", "skill lines") : "",
    ].filter(Boolean);
  const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);
  const added = part(c.entriesAdded, c.bulletsAdded, c.skillsAdded);
  const removed = part(c.entriesRemoved, c.bulletsRemoved, c.skillsRemoved);
  const out = [added.length ? `Adds ${join(added)}.` : "", removed.length ? `Removes ${join(removed)}.` : ""].filter(Boolean);
  if (out.length) return out.join(" ");
  return c.reordered ? "Only the order changes." : "Nothing changes: this is already the base.";
}
