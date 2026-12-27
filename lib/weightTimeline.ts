import { addDays, logicalToday, weekStart } from "./date";
import type { LogItem, PhaseText, WeekLine } from "./weightLog";
import { weightTimelineRecords, type TimelineRecord } from "./weightTimelineRecords";
import type { WeightOrder } from "./weightViews";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface TimelineCounts {
  weighIns: number;
  notes: number;
  breaks: number;
}

/** What the Timeline shows, in display order. */
export type TimelineRow =
  | { kind: "month"; id: string; label: string }
  | { kind: "phase"; id: string; phase: PhaseText }
  | {
      kind: "week"; id: string; start: string; end: string; number: number;
      avg: number; days: number; current: boolean; records: TimelineRecord[]; counts: TimelineCounts;
    }
  /** A week with no weigh-ins that still has notes or a break in it. */
  | { kind: "gap"; id: string; start: string; end: string; records: TimelineRecord[] };

function countsOf(records: TimelineRecord[]): TimelineCounts {
  const c = { weighIns: 0, notes: 0, breaks: 0 };
  for (const r of records) {
    if (r.kind === "break") c.breaks += 1;
    else if (r.kind === "note") c.notes += r.notes.length;
    else {
      c.weighIns += 1;
      c.notes += r.notes.length + (r.entry.note?.trim() ? 1 : 0);
    }
  }
  return c;
}

/**
 * Turns the log, already ordered by orderWeightLog, into the Timeline's rows: each week's
 * records grouped by type, the lines of a week with no weigh-ins gathered under that week's
 * dates, and a month heading wherever the month changes. Everything is placed by its week's
 * Monday, the same key History's anchors use, so a phase starting mid-week sits with its week.
 */
export function weightTimeline(items: LogItem[], order: WeightOrder, today = logicalToday()): TimelineRow[] {
  const rows: TimelineRow[] = [];
  let month = "";
  const heading = (week: string) => {
    const key = week.slice(0, 7);
    if (key === month) return;
    month = key;
    rows.push({ kind: "month", id: `month-${key}`, label: `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}` });
  };
  const thisWeek = weekStart(today);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === "phase") {
      heading(weekStart(item.phase.start));
      rows.push(item);
    } else if (item.kind === "week") {
      heading(item.start);
      const records = weightTimelineRecords(item.lines, order);
      rows.push({
        kind: "week", id: item.id, start: item.start, end: item.end, number: item.number,
        avg: item.avg, days: item.days, current: item.start === thisWeek, records, counts: countsOf(records),
      });
    } else {
      const week = weekStart(item.line.date);
      const lines: WeekLine[] = [item.line];
      while (items[i + 1]?.kind === "between" && weekStart((items[i + 1] as Extract<LogItem, { kind: "between" }>).line.date) === week) {
        lines.push((items[++i] as Extract<LogItem, { kind: "between" }>).line);
      }
      heading(week);
      rows.push({ kind: "gap", id: `gap-${week}`, start: week, end: addDays(week, 6), records: weightTimelineRecords(lines, order) });
    }
  }
  return rows;
}
