import type { Break, WeightEntry } from "./types";
import type { WeekLine, WeightNote } from "./weightLog";
import type { WeightOrder } from "./weightViews";

/**
 * One thing on the Timeline, by what it is in the data: a weigh-in with the notes written on
 * its day, a day with notes and no weigh-in, or a break that began that day.
 */
export type TimelineRecord =
  | { kind: "weighin"; id: string; date: string; entry: WeightEntry; notes: WeightNote[] }
  | { kind: "note"; id: string; date: string; notes: WeightNote[] }
  | { kind: "break"; id: string; date: string; brk: Break };

/**
 * Groups a week's lines, already in display order, into records. A note on a day with a
 * weigh-in belongs to that weigh-in, so it never also reads as a separate reflection, and one
 * whose words match the weigh-in's own note is shown once. A day's notes keep the order they
 * were written in, whichever way the list is sorted.
 */
export function weightTimelineRecords(lines: WeekLine[], order: WeightOrder): TimelineRecord[] {
  const weighed = new Set<string>();
  const notesOn = new Map<string, WeightNote[]>();
  for (const l of lines) {
    if (l.kind === "day") weighed.add(l.date);
    if (l.kind === "note") notesOn.set(l.date, [...(notesOn.get(l.date) ?? []), l.note]);
  }
  if (order === "newest") for (const [d, ns] of notesOn) notesOn.set(d, ns.reverse());

  const own = (lines.filter((l) => l.kind === "day") as Extract<WeekLine, { kind: "day" }>[])
    .reduce((m, l) => (l.entry.note?.trim() ? m.set(l.date, [...(m.get(l.date) ?? []), l.entry.note.trim()]) : m), new Map<string, string[]>());

  const records: TimelineRecord[] = [];
  const placed = new Set<string>();
  for (const l of lines) {
    if (l.kind === "break") records.push({ kind: "break", id: `break-${l.brk.id}`, date: l.date, brk: l.brk });
    else if (l.kind === "day") {
      const first = !placed.has(l.date);
      placed.add(l.date);
      const notes = first ? (notesOn.get(l.date) ?? []).filter((n) => !own.get(l.date)?.includes(n.body.trim())) : [];
      records.push({ kind: "weighin", id: `day-${l.entry.id}`, date: l.date, entry: l.entry, notes });
    } else if (!weighed.has(l.date) && !placed.has(l.date)) {
      placed.add(l.date);
      records.push({ kind: "note", id: `notes-${l.date}`, date: l.date, notes: notesOn.get(l.date)! });
    }
  }
  return records;
}
