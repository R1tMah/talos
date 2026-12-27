"use client";

import type { ReactNode } from "react";
import { addDays, fmtDay, fromISO, logicalToday } from "@/lib/date";
import { weekRange } from "@/lib/weekRange";
import type { ChartAnnotation } from "@/lib/annotationsAt";
import type { PhaseRow } from "@/lib/weightData";
import type { WeekRow } from "@/lib/stats";
import type { Break, Phase } from "@/lib/types";
import { IconX } from "./Icons";

// Ranges from another year carry it, so a week two years back isn't read as this year's.
function span(start: string, end: string | null) {
  const year = fromISO(end ?? start).getFullYear();
  const tail = year === fromISO(logicalToday()).getFullYear() ? "" : `, ${year}`;
  if (end === null) return `${fmtDay(start)}${tail} – ongoing`;
  return (end === start ? fmtDay(start) : weekRange(start, end)) + tail;
}

/**
 * What the weight chart's selection shows under it: the selected week, or a phase or break
 * opened from it, each with only what was recorded. With nothing selected, the hint.
 */
export function WeightChartDetail({
  week, current, items, open, phases, phaseRows, breaks, hint, onOpen, onClose, onClear, onShowWeek, onPhase, onBreak,
}: {
  week: WeekRow | null;
  /** The selected week is this week, still under way: the only one called partial. */
  current: boolean;
  /** The phases and breaks covering the selected week. */
  items: ChartAnnotation[];
  open: ChartAnnotation | null;
  phases: Phase[];
  phaseRows?: PhaseRow[];
  breaks: Break[];
  hint: ReactNode;
  onOpen: (a: ChartAnnotation) => void;
  /** Closes the open phase or break, back to the week when one is selected. */
  onClose: () => void;
  onClear: () => void;
  onShowWeek?: (week: string) => void;
  onPhase?: (id: string) => void;
  onBreak?: (b: Break) => void;
}) {
  const phase = (id: string) => phases.find((p) => p.id === id);
  const brk = (id: string) => breaks.find((b) => b.id === id);
  const name = (a: ChartAnnotation) =>
    a.kind === "phase" ? `Phase: ${phase(a.id)?.name || "unnamed"}` : `Break: ${brk(a.id)?.label || "unnamed"}`;

  const close = (label: string, onClick: () => void) => (
    <button type="button" className="weight-chart-close" aria-label={label} onClick={onClick}>
      <IconX size={16} />
    </button>
  );

  if (open?.kind === "phase") {
    const p = phase(open.id);
    if (!p) return null;
    const row = phaseRows?.find((r) => r.id === p.id);
    const title = row ? row.name : p.name;
    const targets = [
      row?.calories != null && `${row.calories.toLocaleString()} cal`,
      row?.protein != null && `${row.protein} g protein`,
    ].filter(Boolean);
    return (
      <div className="weight-chart-detail" aria-live="polite">
        <div className="weight-chart-detail-head">
          <span className="phase-swatch" aria-hidden />
          <span className="weight-chart-detail-title">
            <span className="faint">Phase</span>
            {title ? ` · ${title}` : ""}
          </span>
          {close(week ? "Back to the week" : "Close phase", onClose)}
        </div>
        <div className="num faint">{span(p.start, row ? row.end : p.end)}</div>
        {targets.length > 0 && <div className="num">Targets: {targets.join(" · ")}</div>}
        {row?.description && <p className="weight-chart-detail-note">{row.description}</p>}
        <div className="weight-chart-detail-actions">
          {onPhase && (
            <button type="button" className="btn btn-sm" onClick={() => onPhase(p.id)}>
              Edit phase
            </button>
          )}
          {week && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
              Back to {current ? "this week" : `week of ${fmtDay(week.week)}`}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (open?.kind === "break") {
    const b = brk(open.id);
    if (!b) return null;
    return (
      <div className="weight-chart-detail" aria-live="polite">
        <div className="weight-chart-detail-head">
          <span className="break-swatch" aria-hidden />
          <span className="weight-chart-detail-title">
            <span className="faint">Break</span>
            {b.label ? ` · ${b.label}` : ""}
          </span>
          {close(week ? "Back to the week" : "Close break", onClose)}
        </div>
        <div className="num faint">{span(b.start, b.end)}</div>
        {(onBreak || week) && (
          <div className="weight-chart-detail-actions">
            {onBreak && (
              <button type="button" className="btn btn-sm" onClick={() => onBreak(b)}>
                Edit break
              </button>
            )}
            {week && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
                Back to {current ? "this week" : `week of ${fmtDay(week.week)}`}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (!week) {
    return (
      <div className="weight-chart-detail weight-chart-detail-hint" aria-live="polite">
        {hint}
      </div>
    );
  }

  return (
    <div className="weight-chart-detail" aria-live="polite">
      <div className="weight-chart-detail-head">
        <span className="weight-chart-detail-title num">
          {current ? "This week" : span(week.week, addDays(week.week, 6))}
          {" · "}
          <span style={{ color: "var(--accent)", fontWeight: 600 }}>{week.avg.toFixed(1)}</span>
          <span className="faint"> lb avg</span>
        </span>
        {close("Clear selection, back to the latest week", onClear)}
      </div>
      <div className="num faint">
        {week.days} of 7 days{current ? " · partial" : ""}
      </div>
      {(items.length > 0 || onShowWeek) && (
        <div className="weight-chart-detail-actions">
          {items.map((a) => (
            <button key={`${a.kind}-${a.id}`} type="button" className="btn btn-sm weight-chart-chip" onClick={() => onOpen(a)}>
              <span className={a.kind === "phase" ? "phase-swatch" : "break-swatch"} aria-hidden />
              {name(a)}
            </button>
          ))}
          {onShowWeek && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onShowWeek(week.week)}>
              Show in history
            </button>
          )}
        </div>
      )}
    </div>
  );
}
