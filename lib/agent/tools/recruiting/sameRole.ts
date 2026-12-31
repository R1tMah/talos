import { roleWords } from "./roleWords";

/** True when a position is exactly the named role, word for word (filler like "role" and "the" aside). */
export function sameRole(position: string, which: string): boolean {
  return roleWords(position).join(" ") === roleWords(which).join(" ");
}
