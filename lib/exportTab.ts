/**
 * Per-tab export: one tab's entries as markdown (clipboard) or CSV (download).
 * Every export is built from Supabase data by the screen (or lib/exportLive.ts);
 * there is no local-data fallback.
 */
import { fmtDay } from "./date";

/** Names the downloaded file: talos-<tab>-<date>.csv. */
export type ExportTab =
  | "weight" | "lifts" | "nutrition" | "leetcode" | "applications" | "callbacks" | "workouts" | "content" | "journal" | "personal" | "talos" | "sysdesign" | "aiassisted" | "notes" | "runs" | "finances" | "longterm" | "chess";

type Row = Record<string, string>;

export interface TabExport {
  title: string;
  columns: { key: string; label: string }[];
  rows: Row[];
  /** Long free-text column. Markdown shows it under each entry instead of in a table. */
  body?: string;
  /** Lines markdown puts under the title (Chess: ratings and totals). CSV leaves them out. */
  intro?: string;
  /** Writes each row as its own markdown entry, in place of a table or `body`'s headings. */
  entry?: (r: Row) => string;
}

/** A failed export read whose message is meant for the owner ("Couldn't load March 2024 from chess.com."). */
export class ExportError extends Error {}

/**
 * A switch on an export that, when on, replaces the screen's rows with a fuller version
 * (Applications: "Include job descriptions"). Off by default; `load` runs only when it's
 * switched on, and null (or an ExportError, which says what failed) means the read failed.
 * A long read (Chess, month by month) reports how far it's got through `progress`.
 */
export interface ExportOption {
  /** "job descriptions" reads as "Include job descriptions". */
  label: string;
  load: (progress?: (text: string) => void) => Promise<TabExport | null>;
}

const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** How a short field reads inside a markdown entry heading. */
function headPart(key: string, v: string) {
  if (!v) return "";
  if (key === "date") return fmtDay(v);
  if (key === "minutes") return `${v} min`;
  if (key === "count") return `${v} sets`;
  if (key === "redo") return "in redo queue";
  return v;
}

export function toMarkdown(t: TabExport) {
  const head = `# ${t.title}, ${t.rows.length} entries${t.intro ? `\n\n${t.intro}` : ""}`;
  if (!t.rows.length) return head;
  if (t.entry) return [head, ...t.rows.map((r) => `\n${t.entry!(r)}`)].join("\n");

  if (t.body) {
    // Short fields become the entry heading; the long text goes underneath.
    const short = t.columns.filter((c) => !["time", "inferred", t.body].includes(c.key));
    return [
      head,
      ...t.rows.map((r) => {
        const title = short.map((c) => headPart(c.key, r[c.key])).filter(Boolean).join(" · ");
        return `\n### ${title}${r[t.body!] ? `\n${r[t.body!]}` : ""}`;
      }),
    ].join("\n");
  }

  return [
    head,
    "",
    `| ${t.columns.map((c) => c.label).join(" | ")} |`,
    `|${t.columns.map(() => "---").join("|")}|`,
    ...t.rows.map((r) => `| ${t.columns.map((c) => cell(r[c.key])).join(" | ")} |`),
  ].join("\n");
}

/**
 * What an export sheet's "Copy as markdown" gives: the tab's own text (Weight's week-by-week
 * log, Long Term's seasons) or else its rows as markdown, then an add-on tab's rows if one is
 * switched on. Settings > Export builds each section with this too, so the two can't drift.
 */
export function copyText(t: TabExport | undefined, text?: string, added?: TabExport | null) {
  const own = text ?? (t ? toMarkdown(t) : "");
  return added ? `${own}\n\n${toMarkdown(added)}` : own;
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function toCsv(t: TabExport) {
  return [t.columns.map((c) => csvCell(c.label)).join(","), ...t.rows.map((r) => t.columns.map((c) => csvCell(r[c.key])).join(","))].join("\n");
}
