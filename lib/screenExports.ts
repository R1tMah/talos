// Exports built from rows a screen already loaded (the `source` kind of ExportButton).
// Kept out of the page files so they can be tested; lib/exportLive.ts has the rest.

import { loadJobDescriptions, type AppEntry } from "./applicationsData";
import type { ExportOption } from "./exportTab";
import { fmtDuration } from "./duration";
import type { TabExport } from "./exportTab";
import type { Transaction } from "./finances";
import type { LiftSet } from "./liftoff";
import { seasonRange } from "./seasons";
import type { Season } from "./seasonsData";
import { paceOf, type Run } from "./runsData";
import { weightLogRows, type LogItem } from "./weightLog";

/** Miles without trailing zeros: 3, 3.1, 3.25. */
export const mi = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

/**
 * The Applications export. Job descriptions are long and private, so they're in it only
 * when the owner switches "Include job descriptions" on: then `jds` (application id → text,
 * fetched only for that) adds a Job description column, which markdown puts under each entry.
 */
export function applicationsExport(rows: AppEntry[], jds?: Map<string, string>): TabExport {
  return {
    title: "Applications",
    columns: [
      { key: "date", label: "Date" }, { key: "company", label: "Company" }, { key: "position", label: "Position" },
      { key: "status", label: "Status" }, { key: "resume", label: "Resume" },
      ...(jds ? [{ key: "job_description", label: "Job description" }] : []),
    ],
    rows: rows.map((a) => ({
      date: a.date, company: a.company, position: a.position, status: a.status, resume: a.resume ?? "",
      ...(jds ? { job_description: jds.get(a.id) ?? "" } : {}),
    })),
    ...(jds ? { body: "job_description" } : {}),
  };
}

/**
 * "Include job descriptions" on the Applications export, off by default. Only switching it
 * on reads the job_description column (loadJobDescriptions); the screen's own rows never
 * carry it.
 */
export function jdExportOption(rows: AppEntry[], load: () => Promise<Map<string, string> | null> = loadJobDescriptions): ExportOption {
  return {
    label: "job descriptions",
    load: async () => {
      const jds = await load();
      return jds ? applicationsExport(rows, jds) : null;
    },
  };
}

export function runsExport(runs: Run[]): TabExport {
  return {
    title: "Runs",
    columns: [
      { key: "date", label: "Date" }, { key: "miles", label: "Miles" }, { key: "time", label: "Time" },
      { key: "pace", label: "Pace (/mi)" }, { key: "cal", label: "Calories (est.)" }, { key: "note", label: "Note" },
    ],
    rows: runs.map((r) => ({
      date: r.date, miles: mi(r.miles), time: fmtDuration(r.seconds), pace: fmtDuration(paceOf(r)),
      cal: r.calories == null ? "" : String(r.calories), note: r.note ?? "",
    })),
  };
}

/** PNC checking transactions, newest first. Amounts are signed: negative = spent. */
export function financesExport(txns: Transaction[]): TabExport {
  return {
    title: "Finances",
    columns: [
      { key: "date", label: "Date" }, { key: "amount", label: "Amount" }, { key: "description", label: "What" },
      { key: "category", label: "Category" }, { key: "note", label: "Note" },
    ],
    rows: txns.map((t) => ({
      date: t.date, amount: t.amount.toFixed(2), description: t.description, category: t.category ?? "", note: t.note ?? "",
    })),
  };
}

/** Spreadsheet rows for the CSV; "Copy" uses weightLogText instead. Oldest first. */
export function weightExport(log: LogItem[]): TabExport {
  return {
    title: "Weight",
    columns: [
      { key: "week", label: "Week" }, { key: "date", label: "Date" }, { key: "lb", label: "lb" },
      { key: "week_avg", label: "Week average" }, { key: "note", label: "Note" }, { key: "break", label: "Break" },
    ],
    rows: weightLogRows(log),
  };
}

/** Every Lifts set, oldest first, as Liftoff exported it: one row per set. */
export function liftsExport(sets: LiftSet[]): TabExport {
  const n = (v: number | null) => (v == null ? "" : String(v));
  return {
    title: "Lifts",
    columns: [
      { key: "date", label: "Date" }, { key: "workout", label: "Workout" }, { key: "exercise", label: "Exercise" }, { key: "set", label: "Set" },
      { key: "weight", label: "Weight" }, { key: "reps", label: "Reps" }, { key: "distance", label: "Distance" }, { key: "seconds", label: "Seconds" },
      { key: "rpe", label: "RPE" }, { key: "duration", label: "Workout length" }, { key: "notes", label: "Notes" },
    ],
    rows: sets.map((s) => ({
      date: s.date, workout: s.workout, exercise: s.exercise, set: String(s.order), weight: n(s.weight), reps: n(s.reps),
      distance: n(s.distance), seconds: n(s.seconds), rpe: n(s.rpe), duration: s.duration ?? "", notes: s.notes ?? "",
    })),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "May 17, 2026": Long Term spans years, so the year is always shown. */
const fullDay = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;

/** Oldest season first (the order they were written), whatever order the screen shows. */
const inOrder = (seasons: Season[]) => [...seasons].sort((a, b) => a.position - b.position);

/**
 * All of Long Term as markdown, oldest season first: each season's name, its dates if set, its plan, then
 * every update under its heading as written (or its date). The owner's text is copied
 * exactly; only the headings are added.
 */
export function longTermText(seasons: Season[]) {
  const blocks = [`# Long Term, ${seasons.length} ${seasons.length === 1 ? "season" : "seasons"}`];
  for (const s of inOrder(seasons)) {
    blocks.push(`## ${s.name}`);
    const range = seasonRange(s.startsOn, s.endsOn);
    if (range) blocks.push(range);
    if (s.plan.trim()) blocks.push(`### Plan\n${s.plan}`);
    for (const n of s.notes) {
      const head = n.label?.trim() || (n.date ? fullDay(n.date) : "Update");
      blocks.push(`### ${head}\n${n.body}`);
    }
  }
  return blocks.join("\n\n") + "\n";
}

/** Spreadsheet rows, oldest season first: its dates if set, its plan, then one row per update. */
export function longTermExport(seasons: Season[]): TabExport {
  const rows: Record<string, string>[] = [];
  for (const s of inOrder(seasons)) {
    const range = seasonRange(s.startsOn, s.endsOn);
    if (range) rows.push({ season: s.name, date: s.startsOn ?? "", heading: "Dates", text: range });
    if (s.plan.trim()) rows.push({ season: s.name, date: "", heading: "Plan", text: s.plan });
    for (const n of s.notes) rows.push({ season: s.name, date: n.date ?? "", heading: n.label ?? "", text: n.body });
  }
  return {
    title: "Long Term",
    columns: [{ key: "season", label: "Season" }, { key: "date", label: "Date" }, { key: "heading", label: "Heading" }, { key: "text", label: "Text" }],
    rows,
    body: "text",
  };
}
