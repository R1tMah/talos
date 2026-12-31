import type { SavedView } from "../SavedView";

/** A further write's card. `notSaved`: a line saying part of it wasn't written, never shown as saved. */
export type AlsoSaved = { label: string; actionId: string | null; view?: SavedView; notSaved?: true };
