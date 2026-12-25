// 9D-07: the owner's existing resumes survive 9D. The golden files hold what the code before
// 9D-02 generated (resumeGolden.test.ts checks generate() itself); here the Tailor screen's own
// path (base → draft → Copy LaTeX / Download .txt) must give the same bytes, the owner's legacy
// swe/aiml tags must keep pointing at SWE and AI/ML (also after a rename), and nothing may write
// a saved snapshot's text.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BankBulletRow, BankEntryRow } from "@/lib/resumeBank";
import { addEntry, draftFromBase, toSelection, type BuilderBank, type BuilderTemplate } from "@/lib/resumeBuilder";
import { baseKey } from "@/lib/resumeBaseKey";
import { baseTags } from "@/lib/resumeBaseTags";
import { tagNames } from "@/lib/resumeTagNames";
import { draftTex } from "@/lib/draftTex";
import { merge, parse, toPlainText, type MergeResult } from "@/lib/resumeTex";

const ROOT = new URL("../../", import.meta.url).pathname;
const fixture = (name: string) => readFileSync(`${ROOT}tests/fixtures/resumeTex/${name}`, "utf8");
const golden = (name: string) => readFileSync(`${ROOT}tests/fixtures/resumeTex/golden/${name}`, "utf8");
const T = "2026-11-01T00:00:00.000Z";

/** The merged bank as the import writes it: one row per entry, bullet and skill line, ids = merge keys. */
function bankFrom(m: MergeResult): BuilderBank {
  const entries: BankEntryRow[] = m.entries.map((e) => ({
    id: e.key, kind: e.kind, title: e.title ?? null, org: e.org ?? null, tech: e.tech ?? null,
    dates_text: e.datesText ?? null, url: e.url ?? null, raw_tex: e.rawTex ?? null, tags: [...e.tags], created_at: T,
  }));
  const bullets: BankBulletRow[] = m.entries.flatMap((e) =>
    e.bullets.map((b) => ({ id: b.key, entry_id: e.key, body: b.body, format: b.format, tags: [...b.tags], source: "import", created_at: T })),
  );
  const skillLines = m.skillLines.map((l) => ({ id: l.key, category: l.category, body: l.body, tags: [...l.tags], created_at: T }));
  return { entries, bullets, skillLines };
}

function owner() {
  const m = merge(parse(fixture("swe.tex")), parse(fixture("aiml.tex")));
  const bank = bankFrom(m);
  const templates = m.templates.map((t, i) => ({
    tex: t,
    row: {
      id: `t${i}`,
      name: t.name,
      // Templates from before 20261224130000_resume_bases have no tag_key.
      tagKey: null as string | null,
      sectionOrder: [...t.sectionOrder, "Leadership"],
      baseSelection: {
        entries: t.baseSelection.entries.map((e) => ({ entry_id: e.entryKey, bullet_ids: [...e.bulletKeys] })),
        skill_lines: [...t.baseSelection.skillLineKeys],
      },
    } satisfies BuilderTemplate & { tagKey: string | null },
  }));
  return { bank, templates };
}

describe("9D-07: the owner's export through the Tailor screen", () => {
  it("a fresh draft of each base copies the same LaTeX and plain text as before 9D", () => {
    const { bank, templates } = owner();
    expect(templates.map((t) => t.row.name)).toEqual(["SWE", "AI/ML"]);
    for (const { tex, row } of templates) {
      const slug = row.name.replace(/[^A-Za-z]/g, "").toLowerCase();
      const sel = toSelection(draftFromBase(row, bank), bank, row.sectionOrder);
      const tpl = { preambleTex: tex.preambleTex, headerTex: tex.headerTex, skillsOpenTex: tex.skillsOpenTex, sectionOrder: row.sectionOrder };
      expect(draftTex(tpl, sel), row.name).toBe(golden(`merged.${slug}.tex`));
      expect(toPlainText(tpl, sel), row.name).toBe(golden(`merged.${slug}.plain.txt`));
    }
  });
});

describe("9D-07: legacy swe/aiml tags", () => {
  it("the SWE and AI/ML templates keep the keys their bank items carry, and label them by name", () => {
    const { bank, templates } = owner();
    const [swe, aiml] = templates.map((t) => t.row);
    expect([baseKey(swe), baseKey(aiml)]).toEqual(["swe", "aiml"]);
    const bases = baseTags([swe, aiml]);
    expect(bases).toEqual([{ key: "swe", label: "SWE" }, { key: "aiml", label: "AI/ML" }]);
    // Every imported tag is one of the two keys, so no chip goes missing.
    const tags = new Set([...bank.entries, ...bank.bullets, ...bank.skillLines].flatMap((x) => x.tags));
    expect([...tags].sort()).toEqual(["aiml", "swe"]);
    expect(tagNames(["aiml", "swe"], bases)).toBe("SWE, AI/ML");
  });

  it("adding an entry from the bank picks the bullets tagged for that base, the same after renaming it", () => {
    const { bank, templates } = owner();
    const swe = templates[0].row;
    const shared = bank.entries.find((e) => {
      const bs = bank.bullets.filter((b) => b.entry_id === e.id);
      return bs.some((b) => b.tags.includes("swe")) && bs.some((b) => !b.tags.includes("swe"));
    });
    expect(shared, "the fixtures need an entry with bullets for one base only").toBeDefined();
    const pick = (t: typeof swe) => addEntry({ ...draftFromBase(t, bank), entries: [] }, shared!, bank, baseKey(t)).entries[0].bullets.map((b) => b.bankId);
    const before = pick(swe);
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((id) => bank.bullets.find((b) => b.id === id)!.tags.includes("swe"))).toBe(true);
    // update_resume_template freezes the legacy key into tag_key on a rename (check-resume-bases.mjs).
    const renamed = { ...swe, name: "Software", tagKey: "swe" };
    expect(pick(renamed)).toEqual(before);
    expect(baseTags([renamed, templates[1].row])[0]).toEqual({ key: "swe", label: "Software" });
  });
});

describe("9D-07: a saved snapshot's text is never written", () => {
  const code = ["app", "lib", "components", "utils"].flatMap(function walk(dir: string): string[] {
    return readdirSync(`${ROOT}${dir}`, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(`${dir}/${d.name}`) : /\.(ts|tsx)$/.test(d.name) && d.name !== "database.types.ts" ? [`${dir}/${d.name}`] : [],
    );
  });

  it("no app code writes application_resumes directly: every from() on it only reads", () => {
    const hits = code.flatMap((f) => {
      const src = readFileSync(`${ROOT}${f}`, "utf8");
      return [...src.matchAll(/from\(\s*["']application_resumes["']\s*\)([^;]*)/g)].map((m) => ({ f, rest: m[1] }));
    });
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.rest, h.f).not.toMatch(/\.(update|upsert|insert|delete)\(/);
  });

  it("no database function sets selection, tex, tex_hash or template_id on an existing row", () => {
    const migrations = readdirSync(`${ROOT}supabase/migrations`).filter((f) => f.endsWith(".sql")).sort();
    // Every UPDATE of the table in any migration, live or superseded. Undo's generic replay
    // (dynamic SQL) only puts back a row as an action logged it, so it can't make new text.
    const updates = migrations.flatMap((f) =>
      [...readFileSync(`${ROOT}supabase/migrations/${f}`, "utf8").matchAll(/update\s+public\.application_resumes\b[\s\S]*?(?:where|returning|;)/gi)].map((m) => `${f}: ${m[0]}`),
    );
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) {
      const set = u.match(/\bset\b([\s\S]*)/i)?.[1] ?? "";
      expect(set, u).not.toMatch(/\b(selection|tex|tex_hash|template_id)\s*=/);
    }
  });
});
