// No "use client": pure, so it's unit tested.

import type { Contact } from "./Contact";
import { foldText } from "./foldText";

type Searchable = Pick<Contact, "name" | "organization" | "role" | "notes">;

/**
 * The rows whose name, organization, role or notes hold every word of `query`, accents and
 * case ignored, in the order given. A blank query keeps them all.
 */
export function searchContacts<T>(rows: readonly T[], query: string, of: (row: T) => Searchable = (row) => row as unknown as Searchable): T[] {
  const words = foldText(query).split(" ").filter(Boolean);
  if (!words.length) return [...rows];
  return rows.filter((row) => {
    const c = of(row);
    const text = [c.name, c.organization, c.role, c.notes].map(foldText).join("\n");
    return words.every((w) => text.includes(w));
  });
}
