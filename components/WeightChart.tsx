"use client";

import { useEffect, useRef, useState } from "react";
import { breakEnd, fmtRange } from "@/lib/breaks";
import { addDays, daysBetween, fmtDay, logicalToday, todayISO, weekStart } from "@/lib/date";
import { weekRange } from "@/lib/weekRange";
import type { WeekRow } from "@/lib/stats";
import type { Break, Phase } from "@/lib/types";
import type { PhaseRow } from "@/lib/weightData";
import { annotationsAt, type ChartAnnotation } from "@/lib/annotationsAt";
import { chartTextScale } from "@/lib/chartTextScale";
import { stepWeek } from "@/lib/stepWeek";
import { weightChartRange, type WeightChartRange } from "@/lib/weightChartRange";
import { weightChartRanges } from "@/lib/weightChartRanges";
import { weightChartSegments } from "@/lib/weightChartSegments";
import { WeightChartDetail } from "./WeightChartDetail";
import { WeightRangePicker } from "./WeightRangePicker";

// Label sizes for 10px text: a rough average glyph width (uppercase phase names also get
// 0.06em letter spacing), so labels can be placed without measuring the DOM.
const PHASE_CH = 7;
const DATE_W = 40; // "Sep 30"
const GAP = 6;

/**
 * Phase names that fit: each inside its own band (from 6px in) and clear of the previous
 * name. A name too long for its band falls back to its first word ("2250 cal" → "2250");
 * if that doesn't fit either, the phase goes unlabeled here, and the header names the
 * selected week's phase.
 */
export function placePhaseLabels(bands: { id: string; name: string; x0: number; x1: number }[], right: number, scale = 1) {
  const ch = PHASE_CH * scale;
  const out: { id: string; name: string; x: number }[] = [];
  let lastEnd = -Infinity;
  for (const b of [...bands].sort((p, q) => p.x0 - q.x0)) {
    const x = b.x0 + GAP;
    if (x < lastEnd + GAP) continue;
    const full = b.name.trim().toUpperCase();
    const name = [full, full.split(/\s+/)[0]].find((n) => n && x + n.length * ch <= Math.min(b.x1, right) - 2);
    if (!name) continue;
    out.push({ id: b.id, name, x });
    lastEnd = x + name.length * ch;
  }
  return out;
}

/**
 * Which points get a date under the axis: up to one per ~70px, evenly spread, never two
 * that touch. The first is drawn rightward from its point, the last leftward, the rest
 * centred; if the first and last would touch, only the last (the newest) is kept.
 */
export function dateLabelIndexes(xs: number[], width: number, scale = 1) {
  const n = xs.length;
  const dw = DATE_W * scale;
  if (n < 2) return n ? [0] : [];
  const span = (i: number): [number, number] =>
    i === 0 ? [xs[i], xs[i] + dw] : i === n - 1 ? [xs[i] - dw, xs[i]] : [xs[i] - dw / 2, xs[i] + dw / 2];
  const clear = (i: number, kept: number[]) => kept.every((k) => span(i)[0] >= span(k)[1] + GAP || span(k)[0] >= span(i)[1] + GAP);

  const kept = clear(0, [n - 1]) ? [0, n - 1] : [n - 1];
  const want = Math.max(2, Math.min(6, Math.floor(width / (dw * 1.75))));
  for (let j = 1; j < want - 1; j++) {
    const i = Math.round((j * (n - 1)) / (want - 1));
    if (!kept.includes(i) && clear(i, kept)) kept.push(i);
  }
  return kept.sort((p, q) => p - q);
}

/**
 * Weekly averages over phase bands. Breaks are thinner bands on top, placed by
 * day. Days with a note get a dot on the baseline.
 *
 * Hover (a mouse) previews a week in the header; a click, a tap, the end of a touch drag or
 * an arrow key selects one, and the selection stays until it's changed or cleared. The
 * selected week, or a phase or break opened from it, is described under the chart.
 */
export function WeightChart({
  weeks, phases, phaseRows, breaks, noteDays, onPhase, onBreak, onShowWeek,
}: {
  weeks: WeekRow[];
  phases: Phase[];
  /** Every phase's recorded fields (targets, description), for the phase detail. */
  phaseRows?: PhaseRow[];
  breaks: Break[];
  noteDays: string[];
  /** Opens a phase for editing. */
  onPhase?: (id: string) => void;
  /** Opens a break for editing. */
  onBreak?: (b: Break) => void;
  /** Brings a week into view in History. Only an explicit action calls it, never hover. */
  onShowWeek?: (week: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  const [k, setK] = useState(1);
  const [range, setRange] = useState<WeightChartRange>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [hoverBreak, setHoverBreak] = useState<string | null>(null);
  const [open, setOpen] = useState<ChartAnnotation | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      setW(e.contentRect.width);
      setK(chartTextScale(parseFloat(getComputedStyle(document.documentElement).fontSize)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = [...weeks].reverse(); // oldest first
  if (all.length < 2) {
    return (
      <div ref={ref} className="card chart">
        <span className="faint" style={{ fontSize: "var(--t-sm)" }}>
          Two weeks of data needed for a chart.
        </span>
      </div>
    );
  }

  const thisWeek = weekStart(logicalToday());
  const ranges = weightChartRanges(all, logicalToday());
  // A range no longer offered (the history changed under it) falls back to All.
  const shown = ranges.some((o) => o.value === range) ? range : "all";
  const pts = weightChartRange(all, shown, logicalToday());
  const changeRange = (r: WeightChartRange) => {
    const next = weightChartRange(all, r, logicalToday());
    if (selected && !next.some((p) => p.week === selected)) setSelected(null);
    setHover(null);
    setOpen(null);
    setRange(r);
  };
  const picker = ranges.length > 0 && <WeightRangePicker options={ranges} value={shown} onChange={changeRange} />;

  if (pts.length < 2) {
    const label = ranges.find((o) => o.value === shown)?.label.toLowerCase();
    return (
      <div ref={ref} className="card chart">
        <div className="chart-head">
          <span className="label">Weekly average</span>
        </div>
        {picker}
        <p className="weight-chart-empty">
          <span className="faint">
            {pts.length ? "Only one week" : "No weeks"} with weigh-ins in the last {label}.
          </span>{" "}
          <button type="button" className="btn btn-sm" onClick={() => changeRange("all")}>
            Show all
          </button>
        </p>
      </div>
    );
  }

  // Labels, and the room kept around the plot for them, grow with the text size; the plot
  // itself keeps its 156px.
  const fs = 10 * k;
  const PAD = { t: 18 * k, r: 34 * k, b: 26 * k, l: 4 };
  const H = 156 + PAD.t + PAD.b;
  const d0 = pts[0].week;
  const d1 = addDays(pts[pts.length - 1].week, 6);
  const span = daysBetween(d0, d1);
  const x = (d: string) => PAD.l + (daysBetween(d0, d) / span) * (w - PAD.l - PAD.r);

  const vals = pts.map((p) => p.avg);
  const lo = Math.floor(Math.min(...vals) - 0.5);
  const hi = Math.ceil(Math.max(...vals) + 0.5);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const ticks = [lo, (lo + hi) / 2, hi];

  const px = pts.map((p) => ({ ...p, cx: x(addDays(p.week, 3)), cy: y(p.avg) }));
  const path = weightChartSegments(px)
    .map((run) => run.map((p, i) => `${i ? "L" : "M"}${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(""))
    .join("");
  const sel = px.find((p) => p.week === selected) ?? null;
  const a = px.find((p) => p.week === hover) ?? sel ?? px[px.length - 1];
  const mid = addDays(a.week, 3);
  const activePhase = phases.find((ph) => ph.start <= mid && mid <= ph.end && ph.name);

  // Break bands in pixels, clipped to the chart's date range.
  const today = todayISO();
  const bands = breaks
    .map((b) => {
      const s = b.start < d0 ? d0 : b.start;
      const e = breakEnd(b, today) > d1 ? d1 : breakEnd(b, today);
      return s > e ? null : { b, x0: x(s), x1: x(addDays(e, 1)) };
    })
    .filter((v): v is { b: Break; x0: number; x1: number } => v !== null);
  // Phase bands in pixels, clipped the same way; `i` keeps the alternating shade.
  const phaseBands = phases
    .map((ph, i) => {
      const s = ph.start < d0 ? d0 : ph.start;
      const e = ph.end > d1 ? d1 : ph.end;
      return s > e ? null : { id: ph.id, name: ph.name, x0: x(s), x1: x(addDays(e, 1)), i };
    })
    .filter((v): v is { id: string; name: string; x0: number; x1: number; i: number } => v !== null);

  const breaksAt = (mx: number) => bands.filter((v) => mx >= v.x0 - 4 && mx <= v.x1 + 4).map((v) => v.b);
  const weekAt = (mx: number) =>
    px.reduce((best, p) => (Math.abs(p.cx - mx) < Math.abs(best.cx - mx) ? p : best)).week;
  const at = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { mx: e.clientX - rect.left, my: e.clientY - rect.top };
  };

  const preview = (e: React.PointerEvent<SVGSVGElement>) => {
    // A mouse previews as it moves; a finger or pen only while pressed, scrubbing.
    if (e.pointerType !== "mouse" && !e.buttons) return;
    const { mx } = at(e);
    setHover(weekAt(mx));
    setHoverBreak(breaksAt(mx)[0]?.id ?? null);
  };

  const commit = (e: React.PointerEvent<SVGSVGElement>) => {
    const { mx, my } = at(e);
    if (e.pointerType !== "mouse") {
      setHover(null);
      setHoverBreak(null);
    }
    // Above the break bands is the phase names' strip: a tap there opens that phase.
    const band = my < PAD.t - 4 ? phaseBands.find((b) => mx >= b.x0 && mx < b.x1) : undefined;
    if (band) {
      setOpen({ kind: "phase", id: band.id });
      return;
    }
    setSelected(weekAt(mx));
    // One break under the tap opens it; overlapping ones are listed with the week instead.
    const hit = breaksAt(mx);
    setOpen(hit.length === 1 ? { kind: "break", id: hit[0].id } : null);
  };

  const backToPlot = () => plot.current?.focus({ preventScroll: true });
  const clear = () => {
    setSelected(null);
    setOpen(null);
  };

  const onPlotKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!sel) setSelected(px[px.length - 1].week);
      else onShowWeek?.(sel.week);
      return;
    }
    const next = stepWeek(px.map((p) => p.week), sel?.week ?? null, e.key);
    if (next === undefined) return;
    e.preventDefault();
    setSelected(next);
    setOpen(null);
  };

  const onCardKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Escape" || (!open && !sel)) return;
    e.preventDefault();
    if (open) setOpen(null);
    else clear();
    backToPlot();
  };

  const items = sel ? annotationsAt(sel.week, addDays(sel.week, 6), phases, breaks, today) : [];
  const first = px[0].week;
  const last = px[px.length - 1].week;

  return (
    <div ref={ref} className="card chart" onKeyDown={onCardKey}>
      <div className="chart-head">
        <span className="label">Weekly average</span>
        <span className="num" style={{ fontSize: "var(--t-sm)" }}>
          <span className="faint">
            {a.week === thisWeek ? "This week" : weekRange(a.week, addDays(a.week, 6))}
            {activePhase && (
              <>
                {" · "}
                {onPhase ? (
                  <button type="button" className="chart-phase" aria-label={`Edit phase ${activePhase.name}`} onClick={() => onPhase(activePhase.id)}>
                    {activePhase.name}
                  </button>
                ) : activePhase.name}
              </>
            )}{" "}
          </span>
          <span style={{ color: "var(--accent)", fontWeight: 600 }}>{a.avg.toFixed(1)}</span>
          <span className="faint"> lb</span>
        </span>
      </div>
      {picker}
      {/* One tab stop: a labelled group, not role="img", so it can take focus and keys. The
          drawing itself is hidden from assistive tech; the detail below is the live region
          that announces each week the arrows reach. */}
      <div
        ref={plot}
        className="weight-chart-plot"
        tabIndex={0}
        role="group"
        aria-label={`Weekly average weight, ${px.length} weeks from ${fmtDay(first)} to ${
          last === thisWeek ? "this week" : fmtDay(last)
        }. Left and right arrows choose a week, Home and End jump to the first and latest${
          onShowWeek ? ", Enter shows it in history" : ""
        }, Escape clears.`}
        onKeyDown={onPlotKey}
      >
        <svg
          width={w}
          height={H}
          viewBox={`0 0 ${w} ${H}`}
          aria-hidden
          onPointerMove={preview}
          onPointerDown={preview}
          onPointerUp={commit}
          onPointerCancel={() => setHover(null)}
          onPointerLeave={() => {
            setHover(null);
            setHoverBreak(null);
          }}
        >
          {phaseBands.map(({ id, x0, x1, i }) => (
            <rect
              key={id}
              x={x0}
              y={0}
              width={Math.max(0, x1 - x0)}
              height={H - PAD.b}
              fill={i % 2 ? "var(--band-b)" : "var(--band-a)"}
              className={open?.kind === "phase" && open.id === id ? "weight-chart-phase-open" : undefined}
            />
          ))}
          {placePhaseLabels(phaseBands, w - PAD.r, k).map((l) => (
            <text key={l.id} x={l.x} y={11 * k} fontSize={fs} fill="var(--text-3)" letterSpacing="0.06em" className="weight-chart-phase-label">
              {l.name}
            </text>
          ))}

          {bands.map(({ b, x0, x1 }) => (
            <g key={b.id} className={`break-band${hoverBreak === b.id || (open?.kind === "break" && open.id === b.id) ? " active" : ""}`}>
              <rect x={x0} y={PAD.t - 4} width={Math.max(2, x1 - x0)} height={H - PAD.b - PAD.t + 4} />
              <line x1={x0} x2={x0} y1={PAD.t - 4} y2={H - PAD.b} />
              <line x1={x1} x2={x1} y1={PAD.t - 4} y2={H - PAD.b} />
              <title>{`${b.label} · ${fmtRange(b)}`}</title>
            </g>
          ))}

          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray="2 4" />
              <text x={w - PAD.r + 6} y={y(t) + 3.5 * k} fontSize={fs} fill="var(--text-3)">
                {Number.isInteger(t) ? t : t.toFixed(1)}
              </text>
            </g>
          ))}

          <line x1={a.cx} x2={a.cx} y1={PAD.t - 4} y2={H - PAD.b} stroke="var(--border-strong)" />
          {sel && <line x1={sel.cx} x2={sel.cx} y1={PAD.t - 4} y2={H - PAD.b} stroke="var(--accent)" strokeOpacity={0.5} />}
          <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {sel && <circle cx={sel.cx} cy={sel.cy} r={8} fill="var(--accent)" fillOpacity={0.2} />}
          {px.map((p, i) => {
            const on = p === sel || p === a;
            return (
              <circle
                key={p.week}
                cx={p.cx}
                cy={p.cy}
                r={p === sel ? 4.5 : on ? 4 : 3}
                fill={on ? "var(--accent)" : "var(--surface)"}
                stroke="var(--accent)"
                strokeWidth={1.5}
                strokeDasharray={p.partial && i === px.length - 1 ? "2 1.5" : undefined}
              />
            );
          })}

          {noteDays
            .filter((d) => d >= d0 && d <= d1)
            .map((d) => (
              <circle key={d} cx={x(d)} cy={H - PAD.b - 4} r={2} fill="var(--mark-3)">
                <title>Note, {fmtDay(d)}</title>
              </circle>
            ))}

          {dateLabelIndexes(px.map((p) => p.cx), w - PAD.l - PAD.r, k).map((i) => (
            <text
              key={px[i].week}
              x={px[i].cx}
              y={H - 8 * k}
              fontSize={fs}
              fill="var(--text-3)"
              textAnchor={i === 0 ? "start" : i === px.length - 1 ? "end" : "middle"}
            >
              {/* Past a year, the month and year say more than a day that repeats each year. */}
              {span > 366 ? `${fmtDay(px[i].week).split(" ")[0]} ’${px[i].week.slice(2, 4)}` : fmtDay(px[i].week)}
            </text>
          ))}
        </svg>
      </div>
      {/* Takes focus when a phase or break opens from its button, which unmounts, so Escape
          and Tab carry on from here. */}
      <div ref={detail} tabIndex={-1} className="weight-chart-detail-wrap">
      <WeightChartDetail
        week={sel}
        current={sel?.week === thisWeek}
        items={items}
        open={open}
        phases={phases}
        phaseRows={phaseRows}
        breaks={breaks}
        hint={
          <span className="faint">
            Tap or click a week to see its details, or drag across the chart. Tap a phase name or a break to see what you recorded.
          </span>
        }
        onOpen={(o) => {
          setOpen(o);
          requestAnimationFrame(() => detail.current?.focus({ preventScroll: true }));
        }}
        onClose={() => {
          setOpen(null);
          backToPlot();
        }}
        onClear={() => {
          clear();
          backToPlot();
        }}
        onShowWeek={onShowWeek}
        onPhase={onPhase}
        onBreak={onBreak}
      />
      </div>
    </div>
  );
}
