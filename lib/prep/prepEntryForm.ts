// No "use client": pure, so it's unit tested.

import type { PrepEntryInput } from "./prepApi";

/** What the Log / Edit sheet holds, as typed. */
export interface PrepEntryDraft {
  date: string;
  /** The picked activity: a type's id, or a name (a suggestion, or typed). */
  activity: { id: string } | { name: string } | null;
  minutes: string;
  amount: string;
  unit: string;
  notes: string;
  resources: string;
}

const verbatim = (s: string) => (s.trim() ? s : null);

/**
 * The draft as a write, or the first problem to show. Minutes and amount are both optional (an
 * entry alone says "did this"); notes and resources go as typed, blank only when empty. A typed
 * name that is one of `types` (any case) logs as that type, so typing "role research" doesn't
 * ask the database to make a second one.
 */
export function prepEntryForm(
  d: PrepEntryDraft,
  types: readonly { id: string; name: string }[],
): { ok: true; activity: { id: string } | { name: string }; input: PrepEntryInput } | { ok: false; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return { ok: false, error: "Pick a date." };
  let activity = d.activity;
  if (activity && "name" in activity) {
    const name = activity.name.trim();
    if (!name) activity = null;
    else if (name.length > 60) return { ok: false, error: "Activity names are up to 60 characters." };
    else {
      const same = types.find((t) => t.name.toLowerCase() === name.toLowerCase());
      activity = same ? { id: same.id } : { name };
    }
  }
  if (!activity) return { ok: false, error: "Pick or type an activity." };

  const m = d.minutes.trim();
  if (m && !(/^\d+$/.test(m) && +m >= 1 && +m <= 1440)) return { ok: false, error: "Minutes are a whole number from 1 to 1440." };
  const a = d.amount.trim().replace(",", ".");
  const quantity = a ? Number(a) : null;
  if (quantity != null && !(Number.isFinite(quantity) && quantity > 0 && quantity <= 100_000)) {
    return { ok: false, error: "An amount is a number above 0, up to 100,000." };
  }
  const unit = d.unit.trim();
  if (unit && quantity == null) return { ok: false, error: "Add an amount for that unit, or clear the unit." };
  if (unit.length > 30) return { ok: false, error: "Units are up to 30 characters." };
  if (d.notes.length > 20_000) return { ok: false, error: "Notes are up to 20,000 characters." };
  if (d.resources.length > 5_000) return { ok: false, error: "Resources are up to 5,000 characters." };

  return {
    ok: true,
    activity,
    input: {
      date: d.date,
      durationMinutes: m ? Number(m) : null,
      quantity,
      unit: unit || null,
      notes: verbatim(d.notes),
      resources: verbatim(d.resources),
    },
  };
}
