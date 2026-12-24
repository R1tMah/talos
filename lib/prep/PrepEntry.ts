import type { Database } from "../database.types";

type Tables = Database["public"]["Tables"];
export type PrepActivityTypeRow = Tables["prep_activity_types"]["Row"];
export type PrepEntryRow = Tables["prep_entries"]["Row"];

/** One of the user's activity types. Archived ones are hidden from the picker; their entries still read their name. */
export interface PrepActivityType {
  id: string;
  name: string;
  position: number;
  archived: boolean;
}

/** One logged preparation activity. Notes and resources verbatim. */
export interface PrepEntry {
  id: string;
  date: string;
  typeId: string;
  /** The type's current name (by id, so a rename shows on past entries and never changes which type they are). */
  typeName: string;
  durationMinutes: number | null;
  quantity: number | null;
  unit: string | null;
  notes: string | null;
  resources: string | null;
  /** Its opportunity (contract §4 id), or null. Resolve a merged id with opportunityIdOf before comparing. */
  opportunityId: string | null;
  createdAt: string;
}

export interface PrepLog {
  /** Every type not removed, archived included, in the user's order. */
  types: PrepActivityType[];
  /** Live entries, newest day first, then newest logged. */
  entries: PrepEntry[];
}
