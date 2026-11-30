// merge(): combine the parsed SWE and AI/ML files into bank-shaped data with stable synthetic
// keys, plus each file's base selection, per the spec's "Matching across the two files".

import { selectionFromParsed } from "./generate";
import { texReading } from "./scan";
import type { Bullet, BulletFormat, Entry, EntryKind, ParsedTemplate, ParseWarning, Selection, SelectionEntry, SkillLine, SkippedItem } from "./types";

export type Tag = "swe" | "aiml";

/** One input file: its tag, the template name to create ('SWE', 'AI/ML'), and its parse. */
export interface TaggedTemplate {
  tag: Tag;
  name: string;
  parsed: ParsedTemplate;
}

export interface BankBullet extends Bullet {
  /** Stable synthetic key: `<entry key>#b<n>`, n counting from 0 in first-seen order. */
  key: string;
  /** Tags of every file this bullet appears in (whitespace-collapsed match), in input order. */
  tags: Tag[];
}

export interface BankEntry extends Omit<Entry, "bullets"> {
  /** Stable synthetic key from entryKey(); matches the resume_entries unique index. */
  key: string;
  tags: Tag[];
  bullets: BankBullet[];
}

export interface BankSkillLine extends SkillLine {
  /** Stable synthetic key: JSON of ["skill", lowercased category, n], n counting versions of that category. */
  key: string;
  tags: Tag[];
}

/** A template's base_selection by synthetic key; slice 2 swaps keys for row ids. */
export interface BaseSelectionRef {
  sectionOrder: string[];
  entries: { entryKey: string; bulletKeys: string[] }[];
  skillLineKeys: string[];
}

export interface BankTemplate {
  tag: Tag;
  name: string;
  hasDocument: boolean;
  preambleTex: string;
  headerTex: string;
  skillsOpenTex: string;
  sectionOrder: string[];
  baseSelection: BaseSelectionRef;
}

export interface MergeResult {
  /** Bank entries in first-seen order across the inputs. */
  entries: BankEntry[];
  skillLines: BankSkillLine[];
  /** One per input, in input order. */
  templates: BankTemplate[];
  /** Counts for the dry-run report. */
  stats: {
    perTag: Record<string, { entries: number; bullets: number; skillLines: number }>;
    /** Items that matched across files and so carry more than one tag. */
    merged: { entries: number; bullets: number; skillLines: number };
  };
  /** Parse warnings of every input (tagged), plus merge warnings. */
  warnings: ParseWarning[];
  /** Skipped items of every input, tagged. */
  skipped: SkippedItem[];
}

/**
 * The entry key, matching the DB's resume_entries_key index on
 * (kind, lower(org), lower(title), dates), each trimmed. JSON-encoded so a `|` in a field can't
 * make two different entries collide.
 */
export function entryKey(e: { kind: EntryKind; org?: string; title?: string; datesText?: string }): string {
  return JSON.stringify([e.kind, (e.org ?? "").trim().toLowerCase(), (e.title ?? "").trim().toLowerCase(), (e.datesText ?? "").trim()]);
}

/**
 * The text two bullets (or skill lists) must share to merge, the spec's "identical after
 * collapsing whitespace":
 * - plain text (skill lists, plain bullets): whitespace runs collapse to one space, trimmed;
 *   a `%` is just a character.
 * - raw LaTeX: texReading with comments kept, so layout whitespace collapses but a paragraph
 *   break, a comment's text and where a comment ends all still count.
 */
export function matchText(body: string, format: BulletFormat = "latex"): string {
  return format === "plain" ? body.replace(/\s+/g, " ").trim() : texReading(body, 1, true);
}

/** Merge any number of tagged inputs (the spec has two). Pure; same inputs give the same output. */
export function mergeTagged(inputs: TaggedTemplate[]): MergeResult {
  const entries: BankEntry[] = [];
  const byKey = new Map<string, BankEntry>();
  const skillLines: BankSkillLine[] = [];
  const warnings: ParseWarning[] = [];
  const skipped: SkippedItem[] = [];
  const templates: BankTemplate[] = [];
  const perTag: MergeResult["stats"]["perTag"] = {};

  const addTag = (tags: Tag[], tag: Tag) => {
    if (!tags.includes(tag)) tags.push(tag);
  };

  for (const { tag, name, parsed } of inputs) {
    for (const w of parsed.warnings) warnings.push({ ...w, tag });
    for (const s of parsed.skipped) skipped.push({ ...s, tag });
    const selection = selectionFromParsed(parsed);
    const ref: BaseSelectionRef = { sectionOrder: [...parsed.sectionOrder], entries: [], skillLineKeys: [] };
    const seenInFile = new Set<string>();

    for (const e of selection.entries) {
      let key = entryKey(e);
      let bank = byKey.get(key);
      if (bank && e.kind === "education" && matchText(bank.rawTex ?? "") !== matchText(e.rawTex ?? "")) {
        // The DB key would collide, but the blocks differ: keep both, told apart by a title
        // label. Education output is rawTex only, so the label never reaches the .tex.
        warnings.push({ code: "education-differs", message: `The Education blocks differ between files; ${name}'s is kept as a separate entry titled "${name}".`, tag });
        const labelled: Entry = { ...e, title: name };
        key = entryKey(labelled);
        bank = byKey.get(key);
        e.title = name;
      }
      if (bank) {
        const differs = (["url", "tech", "rawTex"] as const).filter((f) => (bank![f] ?? "") !== (e[f] ?? ""));
        if (differs.length) {
          warnings.push({ code: "entry-fields-differ", message: `${describe(e)} has a different ${differs.join(", ")} in ${name}; the first file's is kept.`, tag });
        }
      } else {
        const { bullets: _b, id: _id, ...fields } = e as SelectionEntry;
        bank = { ...fields, key, tags: [], bullets: [] };
        byKey.set(key, bank);
        entries.push(bank);
      }
      if (seenInFile.has(key)) warnings.push({ code: "duplicate-entry", message: `${describe(e)} appears twice in ${name}; both point at one bank entry.`, tag });
      seenInFile.add(key);
      addTag(bank.tags, tag);

      const bulletKeys: string[] = [];
      for (const b of e.bullets) {
        let hit = bank.bullets.find((x) => x.format === b.format && matchText(x.body, b.format) === matchText(b.body, b.format));
        if (!hit) {
          hit = { key: `${key}#b${bank.bullets.length}`, body: b.body, format: b.format, tags: [] };
          bank.bullets.push(hit);
        }
        addTag(hit.tags, tag);
        bulletKeys.push(hit.key);
      }
      ref.entries.push({ entryKey: key, bulletKeys });
    }

    for (const l of selection.skillLines) {
      const cat = l.category.trim().toLowerCase();
      let hit = skillLines.find((x) => x.category.trim().toLowerCase() === cat && matchText(x.body, "plain") === matchText(l.body, "plain"));
      if (!hit) {
        const n = skillLines.filter((x) => x.category.trim().toLowerCase() === cat).length;
        hit = { key: JSON.stringify(["skill", cat, n]), category: l.category, body: l.body, tags: [] };
        skillLines.push(hit);
      }
      addTag(hit.tags, tag);
      ref.skillLineKeys.push(hit.key);
    }

    templates.push({
      tag,
      name,
      hasDocument: parsed.hasDocument,
      preambleTex: parsed.preambleTex,
      headerTex: parsed.headerTex,
      skillsOpenTex: parsed.skillsOpenTex,
      sectionOrder: [...parsed.sectionOrder],
      baseSelection: ref,
    });
  }

  for (const { tag } of inputs) {
    perTag[tag] = {
      entries: entries.filter((e) => e.tags.includes(tag)).length,
      bullets: entries.reduce((n, e) => n + e.bullets.filter((b) => b.tags.includes(tag)).length, 0),
      skillLines: skillLines.filter((l) => l.tags.includes(tag)).length,
    };
  }
  const multi = (t: Tag[]) => t.length > 1;
  const stats = {
    perTag,
    merged: {
      entries: entries.filter((e) => multi(e.tags)).length,
      bullets: entries.reduce((n, e) => n + e.bullets.filter((b) => multi(b.tags)).length, 0),
      skillLines: skillLines.filter((l) => multi(l.tags)).length,
    },
  };
  return { entries, skillLines, templates, stats, warnings, skipped };
}

/** The spec's two files: SWE (tag swe) and AI/ML (tag aiml). */
export function merge(swe: ParsedTemplate, aiml: ParsedTemplate): MergeResult {
  return mergeTagged([
    { tag: "swe", name: "SWE", parsed: swe },
    { tag: "aiml", name: "AI/ML", parsed: aiml },
  ]);
}

/** Turn a key-based base selection back into a self-contained Selection, from the merged bank. */
export function resolveSelection(bank: Pick<MergeResult, "entries" | "skillLines">, ref: BaseSelectionRef): Selection {
  const entries = new Map(bank.entries.map((e) => [e.key, e]));
  const lines = new Map(bank.skillLines.map((l) => [l.key, l]));
  return {
    sectionOrder: [...ref.sectionOrder],
    entries: ref.entries.map(({ entryKey: k, bulletKeys }) => {
      const e = entries.get(k);
      if (!e) throw new Error(`resolveSelection: unknown entry key ${k}`);
      const { key: _k, tags: _t, bullets, ...fields } = e;
      return {
        ...fields,
        bullets: bulletKeys.map((bk) => {
          const b = bullets.find((x) => x.key === bk);
          if (!b) throw new Error(`resolveSelection: unknown bullet key ${bk}`);
          return { body: b.body, format: b.format };
        }),
      };
    }),
    skillLines: ref.skillLineKeys.map((k) => {
      const l = lines.get(k);
      if (!l) throw new Error(`resolveSelection: unknown skill line key ${k}`);
      return { category: l.category, body: l.body };
    }),
  };
}

function describe(e: { kind: string; title?: string; org?: string }): string {
  return `The ${e.kind} "${[e.title, e.org].filter(Boolean).join(", ")}"`;
}
