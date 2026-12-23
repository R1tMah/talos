// Settings > Export: the picked tabs' exports joined into one markdown document, each
// section exactly what that tab's own "Copy as markdown" gives (lib/exports).

import { copyText } from "./exportTab";
import { EXPORTS } from "./exports";
import type { ExportDef } from "./exports/ExportDef";

/** One tab's export: its Copy text and how many rows it has. */
export interface ExportSection {
  text: string;
  count: number;
}

/** How a section is loaded: with its add-on (Weight's Lifts), with its option switched on. */
export interface LoadOptions {
  withAddon?: boolean;
  option?: boolean;
}

/** Throws when a read fails. */
export async function loadSection(def: ExportDef, { withAddon, option }: LoadOptions): Promise<ExportSection> {
  const [own, added] = await Promise.all([def.load({ option }), withAddon && def.addon ? def.addon.load({}) : null]);
  return {
    text: copyText(own.table, own.text, added?.table),
    count: own.table.rows.length + (added?.table.rows.length ?? 0),
  };
}

/** One section of the combined document: which tabs it covers and how to load it. */
export interface Job {
  /** Names its result: the same tab with different options is a different load. */
  id: string;
  entry: ExportDef;
  options: LoadOptions;
  /** "Weight and Lifts" when Lifts rides along as Weight's add-on. */
  label: string;
  order: string;
}

/**
 * The sections for the picked tabs, in list order. An add-on picked with its tab (Lifts with
 * Weight) goes into that tab's section, as the tab's own sheet does; picked alone it's its own.
 */
export function planExport(picked: ReadonlySet<string>, options: ReadonlySet<string>, entries: readonly ExportDef[] = EXPORTS): Job[] {
  const joined = (e: ExportDef) => !!e.addon && picked.has(e.key) && picked.has(e.addon.key) && entries.some((x) => x.key === e.addon!.key);
  const absorbed = new Set(entries.filter(joined).map((e) => e.addon!.key));
  if (picked.has("journals") && entries.some((entry) => entry.key === "journals")) {
    for (const key of ["personal", "journal", "content"]) absorbed.add(key);
    for (const entry of entries) {
      if (entry.key.startsWith("journal-")) absorbed.add(entry.key);
    }
  }
  const jobs: Job[] = [];
  for (const entry of entries) {
    if (!picked.has(entry.key) || absorbed.has(entry.key)) continue;
    const withAddon = joined(entry);
    const option = !!entry.option && options.has(entry.key);
    jobs.push({
      id: `${entry.key}${withAddon ? `+${entry.addon!.key}` : ""}${option ? "+option" : ""}`,
      entry,
      options: { withAddon, option },
      label: withAddon ? `${entry.label} and ${entry.addon!.label}` : option ? `${entry.label} with ${entry.option}` : entry.label,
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
  const tabs = ok.reduce((n, j) => n + (j.options.withAddon ? 2 : 1), 0);
  return {
    status: "ready",
    text: combineExports(date, tabs, loaded.map(({ job, s }) => ({ label: job.label, order: job.order, text: s.text }))),
    entries: loaded.reduce((n, { s }) => n + s.count, 0),
    sections: ok.length,
  };
}
