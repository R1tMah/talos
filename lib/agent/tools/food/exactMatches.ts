import { norm } from "../norm";

const namesOf = (f: { name: string; aliases: string[] }) => [f.name, ...f.aliases].map(norm);

/** The saved meals or foods whose name or an alias is exactly `q`, ignoring case and spacing. */
export function exactMatches<T extends { name: string; aliases: string[] }>(q: string, list: T[]): T[] {
  const k = norm(q);
  return k ? list.filter((x) => namesOf(x).includes(k)) : [];
}
