// Resume Studio, slice 2: pure helpers for the bullet bank screen. No database or React here.

import { latexWarnings, nonAsciiWarnings, sectionKind } from "./resumeTex/index";

export type BankTag = "swe" | "aiml";
export const BANK_TAGS: readonly { tag: BankTag; label: string }[] = [
  { tag: "swe", label: "SWE" },
  { tag: "aiml", label: "AI/ML" },
];
export const tagLabel = (t: string) => BANK_TAGS.find((x) => x.tag === t)?.label ?? t;

export type EntryKind = "experience" | "project" | "education";
export const ENTRY_KINDS: readonly { kind: EntryKind; label: string }[] = [
  { kind: "experience", label: "Experience" },
  { kind: "project", label: "Projects" },
  { kind: "education", label: "Education" },
];

export interface BankEntryRow {
  id: string;
  kind: string;
  title: string | null;
  org: string | null;
  tech: string | null;
  dates_text: string | null;
  url: string | null;
  raw_tex: string | null;
  tags: string[];
  created_at: string;
}

export interface BankBulletRow {
  id: string;
  entry_id: string;
  body: string;
  format: string;
  tags: string[];
  source: string;
  created_at: string;
}

export interface BankEntryWithBullets extends BankEntryRow {
  bullets: BankBulletRow[];
}

/** Entries grouped by kind (experience, projects, education), each with its bullets, in bank order. */
export function groupBank(entries: BankEntryRow[], bullets: BankBulletRow[]): { kind: EntryKind; label: string; entries: BankEntryWithBullets[] }[] {
  const byEntry = new Map<string, BankBulletRow[]>();
  for (const b of [...bullets].sort(byCreated)) {
    const list = byEntry.get(b.entry_id) ?? [];
    list.push(b);
    byEntry.set(b.entry_id, list);
  }
  return ENTRY_KINDS.map(({ kind, label }) => ({
    kind,
    label,
    entries: entries.filter((e) => e.kind === kind).sort(byCreated).map((e) => ({ ...e, bullets: byEntry.get(e.id) ?? [] })),
  }));
}

function byCreated(a: { created_at: string; id: string }, b: { created_at: string; id: string }) {
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** "Software Engineer Intern · Northwind", "Talos", "Education" — the entry's own words, as plain text. */
export function entryLabel(e: Pick<BankEntryRow, "kind" | "title" | "org">): string {
  if (e.kind === "education") return e.title ? `Education (${e.title})` : "Education";
  return [e.title, e.org].filter((x) => x && x.trim()).join(" · ") || "Untitled";
}

export interface BulletWarning {
  code: string;
  message: string;
}

/**
 * Warnings shown under a bullet being typed: for raw LaTeX, unbalanced braces and an unescaped
 * %; for either format, characters outside ASCII that may not compile in Overleaf.
 */
export function bulletWarnings(body: string, format: string): BulletWarning[] {
  const out: BulletWarning[] = [];
  if (format === "latex") for (const w of latexWarnings(body)) out.push({ code: w.code, message: w.message });
  for (const w of nonAsciiWarnings(body)) out.push({ code: "non-ascii", message: w.message });
  return out;
}

/**
 * A list with item i moved one place up (-1) or down (+1); unchanged at either end. Section
 * order is edited this way, as whole titles, so a title written over two lines stays one item.
 */
export function moveItem<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Titles the generator wouldn't recognize as a section (so they'd be left out of the output). */
export function unknownSections(order: string[]): string[] {
  return order.filter((s) => !sectionKind(s));
}

/** Tags toggled: adds or removes one, keeping the bank's order (swe, aiml). */
export function toggleTag(tags: string[], tag: BankTag): BankTag[] {
  const set = new Set(tags);
  if (set.has(tag)) set.delete(tag);
  else set.add(tag);
  return BANK_TAGS.map((t) => t.tag).filter((t) => set.has(t));
}

/** A template's base selection as stored: entry and bullet ids in order, plus skill line ids. */
export interface BaseSelection {
  entries: { entry_id: string; bullet_ids: string[] }[];
  skill_lines: string[];
}

/** Reads a stored base_selection defensively; anything malformed counts as empty. */
export function readBaseSelection(v: unknown): BaseSelection {
  const o = (v && typeof v === "object" ? v : {}) as { entries?: unknown; skill_lines?: unknown };
  const entries = Array.isArray(o.entries)
    ? o.entries.flatMap((e) => {
        const x = e as { entry_id?: unknown; bullet_ids?: unknown };
        return typeof x?.entry_id === "string"
          ? [{ entry_id: x.entry_id, bullet_ids: Array.isArray(x.bullet_ids) ? x.bullet_ids.filter((b): b is string => typeof b === "string") : [] }]
          : [];
      })
    : [];
  const skill_lines = Array.isArray(o.skill_lines) ? o.skill_lines.filter((s): s is string => typeof s === "string") : [];
  return { entries, skill_lines };
}

/** "6 entries · 14 bullets · 4 skill lines" for a template's base. */
export function baseSummary(sel: BaseSelection): string {
  const bullets = sel.entries.reduce((n, e) => n + e.bullet_ids.length, 0);
  const p = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return `${p(sel.entries.length, "entry").replace("entrys", "entries")} · ${p(bullets, "bullet")} · ${p(sel.skill_lines.length, "skill line")}`;
}

export interface TemplateText {
  name: string;
  preambleTex: string;
  headerTex: string;
  skillsOpenTex: string;
  sectionOrder: string[];
}

/**
 * Only the template fields an editor changed from what it opened with. Unchanged ones are
 * left out (the database keeps them), so saving a rename in one tab never writes back an
 * older header another tab has since saved.
 */
export function templateChanges(opened: TemplateText, edited: TemplateText): Partial<TemplateText> {
  const out: Partial<TemplateText> = {};
  if (edited.name !== opened.name) out.name = edited.name;
  if (edited.preambleTex !== opened.preambleTex) out.preambleTex = edited.preambleTex;
  if (edited.headerTex !== opened.headerTex) out.headerTex = edited.headerTex;
  if (edited.skillsOpenTex !== opened.skillsOpenTex) out.skillsOpenTex = edited.skillsOpenTex;
  if (edited.sectionOrder.join("\n") !== opened.sectionOrder.join("\n")) out.sectionOrder = edited.sectionOrder;
  return out;
}

/** "3 of 41 bullets mention “kubernetes”" */
export function bulletCountLine(matches: number, total: number, q: string): string {
  return `${matches} of ${total} ${total === 1 ? "bullet" : "bullets"} ${matches === 1 ? "mentions" : "mention"} “${q.trim()}”`;
}
