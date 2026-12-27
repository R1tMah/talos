"use client";

import { fmtDay } from "@/lib/date";
import { IconChevron } from "@/components/Icons";
import { timelineCountsText } from "@/lib/timelineCountsText";
import { weekAnchor } from "@/lib/weekAnchor";
import { weekRangeWithYear } from "@/lib/weekRangeWithYear";
import type { TimelineRow } from "@/lib/weightTimeline";
import { WeightNoteText } from "@/components/WeightNoteText";
import { WeightTimelineRecord, type TimelineHandlers } from "@/components/WeightTimelineRecord";

/**
 * The weight history the way the owner's notes keep it: one card per week, led by its dates,
 * average and days weighed, then its weigh-ins and notes; phases and breaks where they
 * happened. `rows` arrive in display order (weightTimeline). Numbers and the person's own
 * words only.
 */
export function WeightLog({
  rows,
  open,
  onToggle,
  phaseName,
  today,
  ...on
}: {
  rows: TimelineRow[];
  /** Weeks (Mondays) showing their records; the rest show only their header. */
  open: Set<string>;
  onToggle: (week: string) => void;
  phaseName: (id: string) => string | null;
  today?: string;
} & TimelineHandlers) {
  if (!rows.length) return <div className="card"><div className="empty">No weigh-ins yet.</div></div>;
  return (
    <div className="weight-timeline">
      {rows.map((row) => {
        if (row.kind === "month") {
          return (
            <h3 key={row.id} className="weight-month">
              {row.label}
            </h3>
          );
        }
        if (row.kind === "phase") {
          const p = row.phase;
          const name = phaseName(p.id);
          return (
            <div key={row.id} className="card weight-phase">
              <button type="button" className="weight-phase-head" onClick={() => on.onPhase(p.id)}>
                <span className="weight-rec-kind">
                  <span className="phase-swatch" aria-hidden /> Phase starts
                </span>
                <span className="weight-phase-what">
                  {[name, p.calories ? `${p.calories} cal` : null, `from ${fmtDay(p.start)}`].filter(Boolean).join(" · ")}
                </span>
              </button>
              {p.description && <WeightNoteText text={p.description} label="Phase description" onEdit={() => on.onPhase(p.id)} />}
            </div>
          );
        }
        const range = weekRangeWithYear(row.start, row.end, today);
        if (row.kind === "gap") {
          return (
            <section key={row.id} className="card weight-week weight-week-gap" aria-label={`Week of ${range}, no weigh-ins`}>
              <div className="weight-week-head">
                <span className="weight-week-range num">{range}</span>
                <span className="weight-week-stats faint">No weigh-ins</span>
              </div>
              <ul className="weight-recs">
                {row.records.map((r) => (
                  <WeightTimelineRecord key={r.id} record={r} on={on} />
                ))}
              </ul>
            </section>
          );
        }
        const isOpen = open.has(row.start);
        const recordsId = `${weekAnchor(row.start)}-records`;
        return (
          <section key={row.id} id={weekAnchor(row.start)} tabIndex={-1} className="card weight-week weight-history-week" aria-label={`Week of ${range}`}>
            <h4 className="weight-week-h">
              <button type="button" className="weight-week-head" aria-expanded={isOpen} aria-controls={isOpen ? recordsId : undefined} onClick={() => onToggle(row.start)}>
                <span className="weight-week-range num">{range}</span>
                <IconChevron size={16} className={`chev weight-week-chev${isOpen ? " open" : ""}`} aria-hidden />
                <span className="weight-week-stats">
                  <span className="weight-week-avg num">
                    <span className="label">Avg</span> {row.avg.toFixed(1)} <span className="weight-unit">lb</span>
                  </span>
                  <span className="faint num">
                    {row.days} of 7 days{row.current ? " so far" : ""}
                  </span>
                  {/* Counts logged weeks only, as the owner's notes and the export do. */}
                  <span className="faint num weight-week-n" title="Counts only the weeks you weighed in">
                    Week {row.number}
                  </span>
                </span>
                {!isOpen && (
                  <span className="weight-week-closed">
                    <span className="faint">{timelineCountsText(row.counts)}</span>
                    <span className="faint" aria-hidden>·</span>
                    <span className="weight-week-show">Show week</span>
                  </span>
                )}
              </button>
            </h4>
            {isOpen && (
              <ul className="weight-recs" id={recordsId}>
                {row.records.map((r) => (
                  <WeightTimelineRecord key={r.id} record={r} on={on} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
