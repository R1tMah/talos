import type { Json } from "./database.types";
import { adoptDraft, newKey, type BuilderBank, type BuilderTemplate, type Draft, type DraftEntry, type EntryFieldsTex } from "./resumeBuilder";
import { isEntryKind, type EntryKind } from "./resumeTex/index";

const str = (v: unknown): v is string => typeof v === "string";

/**
 * Start from this version: a saved snapshot's frozen selection as a new working draft on
 * `template`. Reads the snapshot only (it's never written back); bullet and skill text come from
 * it exactly, and each Reset to base points at the template's current base (as adoptDraft does).
 * An entry without a bank id (none from the builder lacks one) can't be a draft entry and is
 * skipped. Null when the selection isn't readable (a PDF-only row).
 */
export function draftFromSnapshot(selection: Json | null, template: BuilderTemplate, bank: BuilderBank, now = new Date()): Draft | null {
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) return null;
  const sel = selection as { entries?: unknown; skillLines?: unknown };
  if (!Array.isArray(sel.entries) || !Array.isArray(sel.skillLines)) return null;
  const entries = sel.entries.flatMap((v): DraftEntry[] => {
    const e = v as Record<string, unknown> | null;
    if (!e || !str(e.id) || !isEntryKind(e.kind)) return [];
    const fields: EntryFieldsTex = { kind: e.kind as EntryKind };
    for (const k of ["title", "org", "tech", "datesText", "url", "rawTex"] as const) if (str(e[k]) && e[k] !== "") fields[k] = e[k] as string;
    const bullets = Array.isArray(e.bullets) ? e.bullets : [];
    return [{
      key: newKey("e"),
      entryId: e.id,
      fields,
      bullets: bullets.flatMap((x) => {
        const b = x as Record<string, unknown> | null;
        if (!b || !str(b.body)) return [];
        return [{ key: newKey("b"), body: b.body, format: b.format === "latex" ? ("latex" as const) : ("plain" as const), bankId: str(b.id) ? b.id : null, origin: null }];
      }),
    }];
  });
  const skills = sel.skillLines.flatMap((x) => {
    const l = x as Record<string, unknown> | null;
    if (!l || !str(l.category) || !str(l.body)) return [];
    return [{ key: newKey("s"), category: l.category, body: l.body, bankId: str(l.id) ? l.id : null, origin: null }];
  });
  return adoptDraft({ v: 1, templateId: template.id, entries, skills, updatedAt: now.toISOString() }, template, bank);
}
