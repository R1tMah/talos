import type { Person } from "./Person";

/**
 * The person a /settings/people/<key> route names: by key, then by email, so an invite-only
 * person's link keeps working after "Add notes" gives them a candidate id.
 */
export function findPerson(people: Person[], rawKey: string): Person | null {
  let key = rawKey;
  try {
    key = decodeURIComponent(rawKey);
  } catch {}
  return people.find((p) => p.key === key) ?? people.find((p) => p.email === key.toLowerCase()) ?? null;
}
