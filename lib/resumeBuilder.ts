// Resume Studio, slice 3: the builder's working draft, as pure functions. No database or React.
//
// A draft is the base resume (a template's base_selection resolved from the bank) plus the
// edits made in the builder. It lives on the device only (see draft storage below); Copy LaTeX
// turns it into a frozen Selection, which is what an application keeps.

import { latexToPlain, plainToLatex, resolveSection, toPlainText, type BulletFormat, type EntryKind, type Selection, type SelectionEntry } from "./resumeTex/index";
import type { BankBulletRow, BankEntryRow, BaseSelection } from "./resumeBank";

/** The bank rows the builder reads (lib/resumeBankData's Bank, minus templates). */
export interface BuilderBank {
  entries: BankEntryRow[];
  bullets: BankBulletRow[];
  skillLines: { id: string; category: string; body: string; tags: string[]; created_at: string }[];
}

/** The template fields the builder reads. */
export interface BuilderTemplate {
  id: string;
  name: string;
  sectionOrder: string[];
  baseSelection: BaseSelection;
}

export interface BulletText {
  body: string;
  format: BulletFormat;
}

export interface DraftBullet extends BulletText {
  /** Unique within the draft (React keys, edits). */
  key: string;
  /** The bank bullet this text came from, when it did. */
  bankId: string | null;
  /** What the base had here, for Reset to base. Null for a bullet added in the builder. */
  origin: (BulletText & { bankId: string | null }) | null;
}

/** An entry's own fields (no bullets), as plain text, matching lib/resumeTex's Entry. */
export interface EntryFieldsTex {
  kind: EntryKind;
  title?: string;
  org?: string;
  tech?: string;
  datesText?: string;
  url?: string;
  rawTex?: string;
}

export interface DraftEntry {
  key: string;
  /** The bank entry. Its live fields are used; `fields` is the copy taken when it was added. */
  entryId: string;
  fields: EntryFieldsTex;
  bullets: DraftBullet[];
}

export interface DraftSkill {
  key: string;
  category: string;
  body: string;
  bankId: string | null;
  origin: { category: string; body: string; bankId: string | null } | null;
}

export interface Draft {
  v: 1;
  templateId: string;
  entries: DraftEntry[];
  skills: DraftSkill[];
  /** ISO time of the last change. */
  updatedAt: string;
}

let seq = 0;
/** A key unique within this page's lifetime (drafts loaded from storage keep theirs). */
export function newKey(prefix: string): string {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const s = (v: string | null | undefined) => (v == null || v === "" ? undefined : v);

/** A bank entry's fields as plain text (null and '' become absent). */
export function entryFields(e: BankEntryRow): EntryFieldsTex {
  const out: EntryFieldsTex = { kind: e.kind as EntryKind };
  if (s(e.title)) out.title = e.title!;
  if (s(e.org)) out.org = e.org!;
  if (s(e.tech)) out.tech = e.tech!;
  if (s(e.dates_text)) out.datesText = e.dates_text!;
  if (s(e.url)) out.url = e.url!;
  if (s(e.raw_tex)) out.rawTex = e.raw_tex!;
  return out;
}

const fmt = (f: string): BulletFormat => (f === "latex" ? "latex" : "plain");

function fromBankBullet(b: BankBulletRow, asOrigin: boolean): DraftBullet {
  const text = { body: b.body, format: fmt(b.format) };
  return { key: newKey("b"), ...text, bankId: b.id, origin: asOrigin ? { ...text, bankId: b.id } : null };
}

/** The base resume as a fresh draft. Ids the bank no longer has are skipped. */
export function draftFromBase(template: BuilderTemplate, bank: BuilderBank, now = new Date()): Draft {
  const entries = new Map(bank.entries.map((e) => [e.id, e]));
  const bullets = new Map(bank.bullets.map((b) => [b.id, b]));
  const lines = new Map(bank.skillLines.map((l) => [l.id, l]));
  return {
    v: 1,
    templateId: template.id,
    entries: template.baseSelection.entries.flatMap((ref) => {
      const e = entries.get(ref.entry_id);
      if (!e) return [];
      return [{
        key: newKey("e"),
        entryId: e.id,
        fields: entryFields(e),
        bullets: ref.bullet_ids.flatMap((id) => {
          const b = bullets.get(id);
          return b && b.entry_id === e.id ? [fromBankBullet(b, true)] : [];
        }),
      }];
    }),
    skills: template.baseSelection.skill_lines.flatMap((id) => {
      const l = lines.get(id);
      return l ? [{ key: newKey("s"), category: l.category, body: l.body, bankId: l.id, origin: { category: l.category, body: l.body, bankId: l.id } }] : [];
    }),
    updatedAt: now.toISOString(),
  };
}

const sameText = (a: BulletText, b: { body: string; format: string }) => a.body === b.body && a.format === fmt(b.format);

/** True when the bullet's text isn't what the base had (or it was added in the builder). */
export function bulletEdited(b: DraftBullet): boolean {
  return !b.origin || !sameText(b, b.origin);
}

/**
 * The live bank bullet under `entryId` with exactly this text, if any: the one it came from
 * when unchanged, else any other with the same body and format (an edit saved to the bank).
 */
export function bankBulletFor(b: BulletText & { bankId: string | null }, entryId: string, bank: Pick<BuilderBank, "bullets">): BankBulletRow | null {
  const own = b.bankId ? bank.bullets.find((x) => x.id === b.bankId) : undefined;
  if (own && own.entry_id === entryId && sameText(b, own)) return own;
  return bank.bullets.find((x) => x.entry_id === entryId && sameText(b, x)) ?? null;
}

/** "Save to bank" shows for an edited bullet whose text the bank doesn't have under its entry. */
export function canSaveToBank(b: DraftBullet, entryId: string, bank: Pick<BuilderBank, "bullets">): boolean {
  return bulletEdited(b) && b.body.trim() !== "" && !bankBulletFor(b, entryId, bank);
}

/** The skill line in the bank with exactly this text, if any. */
export function bankSkillFor(l: { category: string; body: string; bankId: string | null }, bank: Pick<BuilderBank, "skillLines">) {
  const own = l.bankId ? bank.skillLines.find((x) => x.id === l.bankId) : undefined;
  if (own && own.category === l.category && own.body === l.body) return own;
  return bank.skillLines.find((x) => x.category === l.category && x.body === l.body) ?? null;
}

export function skillEdited(l: DraftSkill): boolean {
  return !l.origin || l.origin.category !== l.category || l.origin.body !== l.body;
}

/** The entry's fields: the live bank row's when it still exists, else the copy in the draft. */
export function liveFields(e: DraftEntry, bank: Pick<BuilderBank, "entries">): EntryFieldsTex {
  const row = bank.entries.find((x) => x.id === e.entryId);
  return row ? entryFields(row) : e.fields;
}

/**
 * The frozen copy Copy LaTeX saves: every entry's fields, the exact bullet text and format, and
 * the skill lines, plus the section order. Self-contained (generate() needs nothing else but
 * the template's preamble and header). Ids point back at bank rows only where the text is
 * exactly the bank's; they're never needed to regenerate it.
 */
export function toSelection(draft: Draft, bank: BuilderBank, sectionOrder: string[]): Selection {
  return {
    sectionOrder: [...sectionOrder],
    entries: draft.entries.map((e): SelectionEntry => ({
      ...liveFields(e, bank),
      id: e.entryId,
      bullets: e.bullets.map((b) => {
        const row = bankBulletFor(b, e.entryId, bank);
        return row ? { id: row.id, body: b.body, format: b.format } : { body: b.body, format: b.format };
      }),
    })),
    skillLines: draft.skills.map((l) => {
      const row = bankSkillFor(l, bank);
      return row ? { id: row.id, category: l.category, body: l.body } : { category: l.category, body: l.body };
    }),
  };
}

export interface Counts {
  bullets: number;
  words: number;
}

/** Bullets and words (of the plain text, header never included). Numbers only. */
export function counts(selection: Selection, sectionOrder: string[]): Counts {
  const bullets = selection.entries.reduce((n, e) => n + e.bullets.length, 0);
  const words = toPlainText({ sectionOrder }, selection).match(/\S+/g)?.length ?? 0;
  return { bullets, words };
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** "14 bullets · 410 words" */
export const countText = (c: Counts) => `${plural(c.bullets, "bullet")} · ${plural(c.words, "word")}`;

/** The tag a template's bullets carry: SWE → swe, AI/ML → aiml; other names have none. */
export function templateTag(name: string): "swe" | "aiml" | null {
  const n = name.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (n === "swe") return "swe";
  if (n === "aiml" || n === "ml" || n === "ai") return "aiml";
  return null;
}

/**
 * Adds a bank entry with its bullets tagged for the current base, or all of them when none
 * carry that tag. It goes after the last entry of the same kind, else at the end.
 */
export function addEntry(draft: Draft, entry: BankEntryRow, bank: Pick<BuilderBank, "bullets">, tag: string | null): Draft {
  const all = bank.bullets.filter((b) => b.entry_id === entry.id);
  const tagged = tag ? all.filter((b) => b.tags.includes(tag)) : [];
  const chosen = tagged.length ? tagged : all;
  const added: DraftEntry = { key: newKey("e"), entryId: entry.id, fields: entryFields(entry), bullets: chosen.map((b) => fromBankBullet(b, false)) };
  let at = draft.entries.length;
  for (let i = draft.entries.length - 1; i >= 0; i--) {
    if (draft.entries[i].fields.kind === entry.kind) {
      at = i + 1;
      break;
    }
  }
  const entries = [...draft.entries];
  entries.splice(at, 0, added);
  return { ...draft, entries };
}

/**
 * The entries as the output groups them: one group per section in the template's order, each
 * listing its entries' indexes in draft order. Entries whose kind has no section come last, in
 * one group (Copy LaTeX is blocked while there are any).
 */
export function sectionGroups(draft: Pick<Draft, "entries">, sectionOrder: string[]): { kind: string; title: string; indexes: number[] }[] {
  const kindOf = { experience: "experience", projects: "project", education: "education" } as const;
  const out: { kind: string; title: string; indexes: number[] }[] = [];
  const placed = new Set<number>();
  for (const item of sectionOrder) {
    const sec = resolveSection(item);
    if (!sec || sec.kind === "skills") continue;
    const kind = kindOf[sec.kind];
    if (out.some((g) => g.kind === kind)) continue;
    const indexes = draft.entries.flatMap((e, i) => (e.fields.kind === kind ? [i] : []));
    indexes.forEach((i) => placed.add(i));
    if (indexes.length) out.push({ kind, title: sec.title, indexes });
  }
  const rest = draft.entries.flatMap((_, i) => (placed.has(i) ? [] : [i]));
  if (rest.length) out.push({ kind: "none", title: "Not in this template's sections", indexes: rest });
  return out;
}

/** The nearest entry of the same kind before (-1) or after (+1) entry i, or -1. */
export function entryNeighbour(entries: Pick<DraftEntry, "fields">[], i: number, dir: -1 | 1): number {
  for (let j = i + dir; j >= 0 && j < entries.length; j += dir) if (entries[j].fields.kind === entries[i].fields.kind) return j;
  return -1;
}

/**
 * Up/Down on an entry card. The output groups entries by section, so an entry moves past the
 * next entry of its own kind; moving past another section's entry would change nothing.
 */
export function moveEntry(draft: Draft, key: string, dir: -1 | 1): Draft {
  const i = draft.entries.findIndex((x) => x.key === key);
  const j = i < 0 ? -1 : entryNeighbour(draft.entries, i, dir);
  if (j < 0) return draft;
  const entries = [...draft.entries];
  [entries[i], entries[j]] = [entries[j], entries[i]];
  return { ...draft, entries };
}

// ---- Bullet editor ---------------------------------------------------------------------------

export type EditorMode = "plain" | "raw";

export interface EditorStart {
  mode: EditorMode;
  text: string;
  /** Why plain text isn't offered for this raw bullet, when it isn't. */
  refusal: string | null;
}

/** Edit opens on the plain text; a raw bullet that can't convert opens as Raw LaTeX, with why. */
export function editorStart(b: BulletText): EditorStart {
  if (b.format === "plain") return { mode: "plain", text: b.body, refusal: null };
  const p = latexToPlain(b.body);
  return p.ok ? { mode: "plain", text: p.plain, refusal: null } : { mode: "raw", text: b.body, refusal: p.reason };
}

/** The Raw LaTeX toggle: plain → raw escapes; raw → plain only with the known escapes. */
export function toggleMode(mode: EditorMode, text: string): { ok: true; mode: EditorMode; text: string } | { ok: false; reason: string } {
  if (mode === "plain") return { ok: true, mode: "raw", text: plainToLatex(text) };
  const p = latexToPlain(text);
  return p.ok ? { ok: true, mode: "plain", text: p.plain } : { ok: false, reason: p.reason };
}

/**
 * The bullet after Done. Unchanged text keeps the bullet exactly as it was (so an imported raw
 * bullet opened as plain and closed untouched stays raw). Null when the text is empty.
 */
export function editorFinish(before: BulletText | null, mode: EditorMode, text: string): BulletText | null {
  if (text.trim() === "") return null;
  const next: BulletText = { body: text, format: mode === "plain" ? "plain" : "latex" };
  if (before) {
    if (sameText(next, before)) return before;
    const out = mode === "plain" ? plainToLatex(text) : text;
    if (before.format === "latex" && out === before.body) return before;
    if (before.format === "plain" && mode === "raw") {
      const p = latexToPlain(text);
      if (p.ok && p.plain === before.body) return before;
    }
  }
  return next;
}

// ---- Use current resume as base ----------------------------------------------------------------

export interface LeftOut {
  /** entry: removed from the bank. section: the template has no section for its kind. */
  kind: "bullet" | "skill" | "entry" | "section";
  /** Where it is: the entry's label, or the skill category. */
  where: string;
  text: string;
}

/**
 * The draft as a base_selection, by bank id. Only what the bank holds can be a base: a bullet
 * or skill line whose text isn't in the bank (an edit not saved to it, or a new bullet), and an
 * entry the bank has since removed, are left out and listed, so the caller can say so first.
 * `selection` is what the new base resolves to, for base_text.
 */
export function baseFromDraft(draft: Draft, bank: BuilderBank, sectionOrder: string[], label: (e: EntryFieldsTex) => string): {
  base: BaseSelection;
  selection: Selection;
  leftOut: LeftOut[];
} {
  const leftOut: LeftOut[] = [];
  const base: BaseSelection = { entries: [], skill_lines: [] };
  const selection: Selection = { sectionOrder: [...sectionOrder], entries: [], skillLines: [] };
  const sectionOf = { experience: "experience", project: "projects", education: "education" } as const;
  const kinds = new Set(sectionOrder.map((t) => resolveSection(t)?.kind));
  for (const e of draft.entries) {
    const row = bank.entries.find((x) => x.id === e.entryId);
    if (!row) {
      leftOut.push({ kind: "entry", where: label(e.fields), text: label(e.fields) });
      continue;
    }
    // The generator would leave it out (Copy LaTeX blocks it), so a base can't hold it either.
    if (!kinds.has(sectionOf[e.fields.kind])) {
      leftOut.push({ kind: "section", where: `No ${sectionOf[e.fields.kind]} section`, text: label(entryFields(row)) });
      continue;
    }
    const ids: string[] = [];
    const bullets: SelectionEntry["bullets"] = [];
    for (const b of e.bullets) {
      const hit = bankBulletFor(b, e.entryId, bank);
      if (hit && !ids.includes(hit.id)) {
        ids.push(hit.id);
        bullets.push({ id: hit.id, body: hit.body, format: fmt(hit.format) });
      } else if (!hit) {
        leftOut.push({ kind: "bullet", where: label(entryFields(row)), text: b.body });
      }
    }
    base.entries.push({ entry_id: row.id, bullet_ids: ids });
    selection.entries.push({ ...entryFields(row), id: row.id, bullets });
  }
  for (const l of draft.skills) {
    const hit = bankSkillFor(l, bank);
    if (hit && !base.skill_lines.includes(hit.id)) {
      base.skill_lines.push(hit.id);
      selection.skillLines.push({ id: hit.id, category: hit.category, body: hit.body });
    } else if (!hit) {
      leftOut.push({ kind: "skill", where: l.category, text: l.body });
    }
  }
  return { base, selection, leftOut };
}

/** True when two proposals would write the same base: the same ids and the same resolved text. */
export function sameProposal(a: { base: BaseSelection; selection: Selection; leftOut: LeftOut[] }, b: { base: BaseSelection; selection: Selection; leftOut: LeftOut[] }): boolean {
  return JSON.stringify([a.base, a.selection, a.leftOut]) === JSON.stringify([b.base, b.selection, b.leftOut]);
}

/** base_text for Copy as prompt: the plain text of the new base. Never the header. */
export function baseTextOf(selection: Selection, sectionOrder: string[]): string {
  return toPlainText({ sectionOrder }, selection);
}

// ---- Draft storage (this device only) ---------------------------------------------------------

/** A builder for one job: an application, or a to-apply item before it's sent. */
export interface JobOwner {
  kind: "application" | "reminder";
  id: string;
}

/**
 * Whose draft it is: a job's builder, or the Resume tab's Base section, which edits a
 * template's base resume itself and belongs to no application (so it saves no snapshot).
 */
export type DraftOwner = JobOwner | { kind: "base" };

export const isJobOwner = (o: DraftOwner): o is JobOwner => o.kind !== "base";

export const DRAFT_PREFIX = "talos.resumeDraft:";
/** The Base section's drafts, one per template. A prefix of its own, so no job scan ever reads them. */
export const BASE_DRAFT_PREFIX = "talos.resumeBaseDraft:";
export const draftKey = (owner: DraftOwner, templateId: string) =>
  isJobOwner(owner) ? `${DRAFT_PREFIX}${owner.kind}:${owner.id}:${templateId}` : `${BASE_DRAFT_PREFIX}${templateId}`;
const PICK_PREFIX = "talos.resumeBuilderBase:";
export const pickKey = (owner: DraftOwner) => (isJobOwner(owner) ? `${PICK_PREFIX}${owner.kind}:${owner.id}` : `${PICK_PREFIX}base`);

/** What's stored: the draft plus the company it's for (shown on the bank screen). */
export interface StoredDraft {
  draft: Draft;
  company: string;
}

const isStr = (v: unknown): v is string => typeof v === "string";
const optStr = (v: unknown) => v === undefined || typeof v === "string";

function readBullet(v: unknown): DraftBullet | null {
  const b = v as Partial<DraftBullet> | null;
  if (!b || !isStr(b.key) || !isStr(b.body) || (b.format !== "plain" && b.format !== "latex")) return null;
  const o = b.origin as DraftBullet["origin"] | undefined;
  const origin = o && isStr(o.body) && (o.format === "plain" || o.format === "latex") ? { body: o.body, format: o.format, bankId: isStr(o.bankId) ? o.bankId : null } : null;
  return { key: b.key, body: b.body, format: b.format, bankId: isStr(b.bankId) ? b.bankId : null, origin };
}

function readEntry(v: unknown): DraftEntry | null {
  const e = v as Partial<DraftEntry> | null;
  const f = e?.fields as Partial<EntryFieldsTex> | undefined;
  if (!e || !isStr(e.key) || !isStr(e.entryId) || !f || !["experience", "project", "education"].includes(f.kind as string)) return null;
  if (![f.title, f.org, f.tech, f.datesText, f.url, f.rawTex].every(optStr) || !Array.isArray(e.bullets)) return null;
  const fields: EntryFieldsTex = { kind: f.kind as EntryKind };
  for (const k of ["title", "org", "tech", "datesText", "url", "rawTex"] as const) if (isStr(f[k])) fields[k] = f[k];
  return { key: e.key, entryId: e.entryId, fields, bullets: e.bullets.map(readBullet).filter((b): b is DraftBullet => !!b) };
}

function readSkill(v: unknown): DraftSkill | null {
  const l = v as Partial<DraftSkill> | null;
  if (!l || !isStr(l.key) || !isStr(l.category) || !isStr(l.body)) return null;
  const o = l.origin as DraftSkill["origin"] | undefined;
  const origin = o && isStr(o.category) && isStr(o.body) ? { category: o.category, body: o.body, bankId: isStr(o.bankId) ? o.bankId : null } : null;
  return { key: l.key, category: l.category, body: l.body, bankId: isStr(l.bankId) ? l.bankId : null, origin };
}

/** A stored draft, read defensively: anything malformed is null (the base is used instead). */
export function readStoredDraft(raw: string | null, templateId: string): StoredDraft | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  const o = v as { draft?: Partial<Draft>; company?: unknown } | null;
  const d = o?.draft;
  if (!d || d.v !== 1 || d.templateId !== templateId || !Array.isArray(d.entries) || !Array.isArray(d.skills) || !isStr(d.updatedAt)) return null;
  return {
    company: isStr(o.company) ? o.company : "",
    draft: {
      v: 1,
      templateId,
      updatedAt: d.updatedAt,
      entries: d.entries.map(readEntry).filter((e): e is DraftEntry => !!e),
      skills: d.skills.map(readSkill).filter((l): l is DraftSkill => !!l),
    },
  };
}

/** Minimal Storage shape, so tests can pass a Map-backed one. */
export interface KeyStore {
  readonly length: number;
  key(i: number): string | null;
  getItem(k: string): string | null;
}

/** The newest draft on this device for a template, across applications (for the bank screen). */
export function latestDraft(store: KeyStore, templateId: string): (StoredDraft & { owner: JobOwner }) | null {
  let best: (StoredDraft & { owner: JobOwner }) | null = null;
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k || !k.startsWith(DRAFT_PREFIX) || !k.endsWith(`:${templateId}`)) continue;
    const [kind, id] = k.slice(DRAFT_PREFIX.length).split(":");
    if ((kind !== "application" && kind !== "reminder") || !id) continue;
    const d = readStoredDraft(store.getItem(k), templateId);
    if (d && (!best || d.draft.updatedAt > best.draft.updatedAt)) best = { ...d, owner: { kind, id } };
  }
  return best;
}

/** "Copied · saved with Ramp" and the variants Copy LaTeX shows. */
export function copyToast(company: string, outcome: "saved" | "exists" | "failed", clipboard: boolean): string {
  const lead = clipboard ? "Copied" : "Ready to copy";
  if (outcome === "saved") return `${lead} · saved with ${company}`;
  if (outcome === "exists") return `${lead} · already saved with ${company}`;
  return `${lead} · not saved with ${company}. Copy again to retry.`;
}

/** Copy LaTeX in the Base section: the file is copied, and nothing is saved anywhere. */
export function baseCopyToast(clipboard: boolean): string {
  return `${clipboard ? "Copied" : "Ready to copy"} · the base resume, not saved with any application`;
}

/**
 * The Base section's draft against the template's saved base: saved when Save as base would
 * write exactly what's saved (the same bank ids in the same order, nothing left out). leftOut
 * counts what Save as base would leave out (text not in the bank, an entry without a section).
 */
export function baseState(draft: Draft, bank: BuilderBank, template: Pick<BuilderTemplate, "baseSelection" | "sectionOrder">): { saved: boolean; leftOut: number; duplicates: number } {
  const p = baseFromDraft(draft, bank, template.sectionOrder, () => "");
  const saved = template.baseSelection;
  // A second copy of a bank bullet (under one entry) or skill line: a base holds each id once,
  // so Save as base keeps one copy. That makes it a change, not the saved base.
  let duplicates = 0;
  for (const e of draft.entries) {
    const seen = new Set<string>();
    for (const b of e.bullets) {
      const hit = bankBulletFor(b, e.entryId, bank);
      if (hit && seen.has(hit.id)) duplicates++;
      if (hit) seen.add(hit.id);
    }
  }
  const lines = new Set<string>();
  for (const l of draft.skills) {
    const hit = bankSkillFor(l, bank);
    if (hit && lines.has(hit.id)) duplicates++;
    if (hit) lines.add(hit.id);
  }
  const same =
    duplicates === 0 &&
    p.base.skill_lines.join("\n") === saved.skill_lines.join("\n") &&
    p.base.entries.length === saved.entries.length &&
    p.base.entries.every((e, i) => e.entry_id === saved.entries[i].entry_id && e.bullet_ids.join("\n") === saved.entries[i].bullet_ids.join("\n"));
  return { saved: same && p.leftOut.length === 0, leftOut: p.leftOut.length, duplicates };
}

/**
 * A job's draft taken into the Base section (Start from it): the same text, with each bullet's
 * and skill line's Reset to base pointing at the template's current base. A bullet whose bank
 * row (or whose own origin's row) is in that entry's base resets to the base's text; any other
 * gets no reset target and reads as added.
 */
export function adoptDraft(draft: Draft, template: BuilderTemplate, bank: BuilderBank): Draft {
  const base = draftFromBase(template, bank);
  const baseBullets = new Map(base.entries.map((e) => [e.entryId, new Map(e.bullets.map((b) => [b.bankId, b]))]));
  const baseLines = new Map(base.skills.map((l) => [l.bankId, l]));
  return {
    ...draft,
    templateId: template.id,
    entries: draft.entries.map((e) => {
      const inBase = baseBullets.get(e.entryId);
      return {
        ...e,
        bullets: e.bullets.map((b) => {
          const hit = inBase?.get(b.origin?.bankId ?? null) ?? inBase?.get(b.bankId);
          return { ...b, origin: hit?.origin ?? null };
        }),
      };
    }),
    skills: draft.skills.map((l) => {
      const hit = baseLines.get(l.origin?.bankId ?? null) ?? baseLines.get(l.bankId);
      return { ...l, origin: hit?.origin ?? null };
    }),
  };
}

/** Storage with writes, for carrying drafts over. */
export interface KeyStoreRW extends KeyStore {
  setItem(k: string, v: string): void;
}

/**
 * Mark applied makes a to-apply item into an application: its drafts (and the base last picked)
 * carry over to the application, for each template the application has no draft of its own.
 * The item's own copies stay. Returns how many drafts were copied.
 */
export function carryDrafts(store: KeyStoreRW, from: JobOwner[], to: JobOwner): number {
  let n = 0;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k) keys.push(k);
  }
  for (const src of from) {
    const prefix = `${DRAFT_PREFIX}${src.kind}:${src.id}:`;
    for (const k of keys) {
      if (!k.startsWith(prefix)) continue;
      const templateId = k.slice(prefix.length);
      const target = draftKey(to, templateId);
      const raw = store.getItem(k);
      if (store.getItem(target) !== null || !readStoredDraft(raw, templateId)) continue;
      store.setItem(target, raw!);
      n++;
    }
    const pick = store.getItem(pickKey(src));
    if (pick && store.getItem(pickKey(to)) === null) store.setItem(pickKey(to), pick);
  }
  return n;
}
