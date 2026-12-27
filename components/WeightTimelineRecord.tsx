"use client";

import { fmtRange } from "@/lib/breaks";
import { fmtDay, fmtDow } from "@/lib/date";
import type { Break, WeightEntry } from "@/lib/types";
import type { WeightNote } from "@/lib/weightLog";
import type { TimelineRecord } from "@/lib/weightTimelineRecords";
import { WeightNoteText } from "@/components/WeightNoteText";

export interface TimelineHandlers {
  onDay: (e: WeightEntry) => void;
  onBreak: (b: Break) => void;
  onNote: (n: WeightNote) => void;
  onPhase: (id: string) => void;
}

/**
 * One Timeline record, styled by its type in the data. Every row shares one grid: the date in
 * the first column, the weight or the record's kind in the second, and the person's words
 * below, starting under the second column.
 */
export function WeightTimelineRecord({ record: r, on }: { record: TimelineRecord; on: TimelineHandlers }) {
  const day = (
    <span className="weight-rec-date num">
      {fmtDow(r.date)} {fmtDay(r.date)}
    </span>
  );

  if (r.kind === "weighin") {
    return (
      <li className="weight-rec weight-rec-weighin">
        <button type="button" className="weight-rec-main" onClick={() => on.onDay(r.entry)}>
          {day}
          <span className="weight-rec-value num">
            {r.entry.lb.toFixed(1)} <span className="weight-unit">lb</span>
          </span>
        </button>
        {r.entry.note?.trim() && <WeightNoteText className="weight-note-attached" text={r.entry.note} label="Note with this weigh-in" onEdit={() => on.onDay(r.entry)} />}
        {r.notes.map((n) => (
          <WeightNoteText key={n.id} className="weight-note-attached" text={n.body} label="Note" onEdit={() => on.onNote(n)} />
        ))}
      </li>
    );
  }

  if (r.kind === "note") {
    return (
      <li className="weight-rec weight-rec-note">
        <div className="weight-rec-main" role="presentation">
          {day}
          <span className="weight-rec-kind">Note</span>
        </div>
        {r.notes.map((n) => (
          <WeightNoteText key={n.id} className="weight-note-standalone" text={n.body} label="Note" onEdit={() => on.onNote(n)} />
        ))}
      </li>
    );
  }

  return (
    <li className="weight-rec weight-rec-break">
      <button type="button" className="weight-rec-main" onClick={() => on.onBreak(r.brk)}>
        <span className="weight-rec-date num">{fmtRange(r.brk)}</span>
        <span className="weight-rec-kind">
          <span className="break-swatch" aria-hidden /> Break
        </span>
        <span className="weight-rec-label">{r.brk.label}</span>
      </button>
    </li>
  );
}
