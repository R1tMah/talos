"use client";

// Settings > Export: every tab that has an Export sheet, each with a loader that reads its
// full data itself and returns exactly the text that tab's own "Copy as markdown" gives.
// The formatting lives with each tab (lib/screenExports.ts, lib/exportLive.ts,
// lib/weightLog.ts); this only loads the rows and calls the same builders.

import { loadApplications } from "./applicationsData";
import { loadChessExport } from "./chessExportData";
import { loadExport, type LiveTab } from "./exportLive";
import { copyText, type ExportTab, type TabExport } from "./exportTab";
import { loadFinances } from "./financesData";
import { FLAGS } from "./flags";
import { loadLiftsExport } from "./liftoffData";
import { loadRuns } from "./runsData";
import { applicationsExport, financesExport, jdExportOption, longTermExport, longTermText, runsExport, weightExport } from "./screenExports";
import { loadSeasons } from "./seasonsData";
import { tabLabel, type TabKey } from "./tabs";
import { loadWeightData, weightLogOf } from "./weightData";
import { weightLogText } from "./weightLog";

export type ExportKey = Extract<
  ExportTab,
  "weight" | "lifts" | "nutrition" | "runs" | "finances" | "applications" | "callbacks" | "leetcode" | "sysdesign" | "aiassisted" | "personal" | "journal" | "content" | "longterm" | "talos" | "chess"
>;

/** One tab's export: its Copy text and how many rows it has. */
export interface ExportSection {
  text: string;
  count: number;
}

/** How a tab's export is loaded: Weight with its Lifts add-on, Applications with job descriptions, Chess with PGN. */
export interface LoadOptions {
  withLifts?: boolean;
  option?: boolean;
}

export interface ExportEntry {
  key: ExportKey;
  label: string;
  group: string;
  /** The ordering note the tab's sheet shows under its buttons. */
  order: string;
  /** Set when the tab can be archived; archived tabs are greyed out and can't be picked. */
  archive?: TabKey;
  /** A switch the tab's own sheet has (Applications: "Include job descriptions", Chess: "Include PGN"). */
  option?: string;
  /** Throws when a read fails. */
  load: (o: LoadOptions) => Promise<ExportSection>;
}

function must<T>(v: T | null): T {
  if (v == null) throw new Error("export read failed");
  return v;
}

const section = (t: TabExport, text?: string, added?: TabExport | null): ExportSection => ({
  text: copyText(t, text, added),
  count: t.rows.length + (added?.rows.length ?? 0),
});

const live = (tab: LiveTab) => async () => section(await loadExport(tab));

const archivable = (key: TabKey & ExportKey, group: string, order = "newest first"): ExportEntry => ({
  key, label: tabLabel(key), group, order, archive: key, load: live(key as LiveTab),
});

/** Every exportable tab, grouped the way Tabs groups them. Lists order the combined document. */
export const EXPORTS: ExportEntry[] = [
  {
    key: "weight", label: "Weight", group: "Weight", order: "oldest first",
    load: async ({ withLifts }) => {
      const [data, lifts] = await Promise.all([loadWeightData(), withLifts ? loadLiftsExport() : null]);
      const log = weightLogOf(must(data));
      return section(weightExport(log), weightLogText(log), withLifts ? must(lifts) : null);
    },
  },
  { key: "lifts", label: "Lifts", group: "Weight", order: "oldest first", load: async () => section(must(await loadLiftsExport())) },
  { key: "nutrition", label: "Nutrition", group: "Nutrition", order: "newest first", load: live("nutrition") },
  {
    ...archivable("runs", "Runs"),
    load: async () => section(runsExport(must(await loadRuns()))),
  },
  ...(FLAGS.finances
    ? [{
        key: "finances", label: "Finances", group: "Finances", order: "newest first",
        load: async () => section(financesExport(must(await loadFinances()).transactions)),
      } satisfies ExportEntry]
    : []),
  {
    ...archivable("applications", "Recruiting"),
    option: "job descriptions",
    load: async ({ option }) => {
      const rows = must(await loadApplications());
      return section(option ? must(await jdExportOption(rows).load()) : applicationsExport(rows));
    },
  },
  archivable("callbacks", "Recruiting"),
  archivable("leetcode", "Interviews"),
  archivable("sysdesign", "Interviews"),
  archivable("aiassisted", "Interviews"),
  archivable("personal", "Journals"),
  archivable("journal", "Journals"),
  archivable("content", "Journals"),
  {
    ...archivable("longterm", "Once in a while", "oldest season first"),
    load: async () => {
      const seasons = must(await loadSeasons());
      return section(longTermExport(seasons), longTermText(seasons));
    },
  },
  {
    key: "chess", label: "Chess", group: "Chess", order: "newest first", option: "PGN",
    load: async ({ option }) => section(await loadChessExport(!!option)),
  },
  archivable("talos", "Settings"),
];

/** One section of the combined document: which tabs it covers and how to load it. */
export interface Job {
  /** Names its result: the same tab with different options is a different load. */
  id: string;
  entry: ExportEntry;
  options: LoadOptions;
  /** "Weight and Lifts" when Lifts rides along as Weight's add-on. */
  label: string;
  order: string;
}

/**
 * The sections for the picked tabs, in list order. Lifts picked with Weight goes into Weight's
 * section as its add-on, as Weight's own sheet does; picked alone it's its own section.
 */
export function planExport(picked: ReadonlySet<ExportKey>, options: ReadonlySet<ExportKey>, entries: ExportEntry[] = EXPORTS): Job[] {
  const both = picked.has("weight") && picked.has("lifts") && entries.some((e) => e.key === "lifts");
  const jobs: Job[] = [];
  for (const entry of entries) {
    if (!picked.has(entry.key) || (both && entry.key === "lifts")) continue;
    const withLifts = both && entry.key === "weight";
    const option = !!entry.option && options.has(entry.key);
    jobs.push({
      id: `${entry.key}${withLifts ? "+lifts" : ""}${option ? "+option" : ""}`,
      entry,
      options: { withLifts, option },
      label: withLifts ? "Weight and Lifts" : option ? `${entry.label} with ${entry.option}` : entry.label,
      order: entry.order,
    });
  }
  return jobs;
}

/**
 * The combined document: a top line naming the date and tabs, then each section between
 * rules, with its ordering note above the tab's export exactly as its own Copy gives it.
 */
export function combineExports(date: string, tabs: number, sections: { label: string; order: string; text: string }[]) {
  const head = `TALOS export, ${date}, ${tabs} ${tabs === 1 ? "tab" : "tabs"}: ${sections.map((s) => s.label).join(", ")}`;
  return [head, ...sections.map((s) => `---\n\n_${s.label}, ${s.order}._\n\n${s.text}`)].join("\n\n").trimEnd() + "\n";
}

export type JobResult = ExportSection | "loading" | "failed";

/** The combined document once every section has loaded, or what's still missing. */
export type Assembled =
  | { status: "loading"; done: number; total: number }
  | { status: "failed"; failed: Job[] }
  | { status: "ready"; text: string; entries: number; sections: number };

/**
 * Builds the document from loaded sections. A failed section blocks it, so a partial
 * document is never copied by accident, unless the owner chose "Copy without them" for
 * exactly that section (`skip`, by job id). Skipped sections are left out of the top line too.
 */
export function assembleExport(jobs: Job[], results: Record<string, JobResult | undefined>, date: string, skip: ReadonlySet<string> = new Set()): Assembled {
  const done = jobs.filter((j) => results[j.id] && results[j.id] !== "loading").length;
  if (done < jobs.length) return { status: "loading", done, total: jobs.length };
  const failed = jobs.filter((j) => results[j.id] === "failed");
  if (failed.some((j) => !skip.has(j.id))) return { status: "failed", failed };
  const ok = jobs.filter((j) => results[j.id] !== "failed");
  const loaded = ok.map((j) => ({ job: j, s: results[j.id] as ExportSection }));
  const tabs = ok.reduce((n, j) => n + (j.options.withLifts ? 2 : 1), 0);
  return {
    status: "ready",
    text: combineExports(date, tabs, loaded.map(({ job, s }) => ({ label: job.label, order: job.order, text: s.text }))),
    entries: loaded.reduce((n, { s }) => n + s.count, 0),
    sections: ok.length,
  };
}
