/**
 * How a saved card reads, set by the tool that wrote the row, from the stored row: never a
 * model's words, and for a journal never the entry's. Optional: a card without one (an older
 * Chat history message, a tool that sets none) shows its `label` instead.
 *
 * - `title`: what was saved, in the tracker's own words ("Weight saved").
 * - `value`: the key value or record name ("168.2 lb", "Stripe — SWE").
 * - `detail`: the rest worth a glance ("Applied · Dec 27").
 * - `date`: the entry's logical date (YYYY-MM-DD), where a screen can open on that day.
 * - `estimate`: the values are a model's estimate the user confirmed, not exact.
 * - `recordId`: the row's id, where its own screen exists (an application).
 */
export interface SavedView {
  title: string;
  value: string;
  detail?: string;
  date?: string;
  estimate?: true;
  recordId?: string;
}
