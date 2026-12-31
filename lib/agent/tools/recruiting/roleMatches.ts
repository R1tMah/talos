import { roleWords } from "./roleWords";

/** True when a position has every word of the named role, by prefix ("ml" ~ "ML Engineer"). A role with no words matches everything. */
export function roleMatches(position: string, which: string): boolean {
  const pos = roleWords(position);
  return roleWords(which).every((w) => pos.some((p) => p.startsWith(w) || w.startsWith(p)));
}
