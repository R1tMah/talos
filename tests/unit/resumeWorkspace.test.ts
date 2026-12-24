// 9D-03/04: the tailoring workspace's pure half (base changes, Save as a new base, whole-draft
// reset and its Undo, Start from a saved version, the preview and downloads), and a static
// check that nothing the workspace imports can write the bank in place. Fixtures are synthetic.

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { BankBulletRow, BankEntryRow } from "@/lib/resumeBank";
import { draftFromBase, toSelection, type BuilderBank, type BuilderTemplate, type Draft } from "@/lib/resumeBuilder";
import { baseChange } from "@/lib/baseChange";
import { baseChangeText } from "@/lib/baseChangeText";
import { saveAsNewBase } from "@/lib/saveAsNewBase";
import { resetDraftToBase } from "@/lib/resetDraftToBase";
import { undoDraftReset } from "@/lib/undoDraftReset";
import { draftFromSnapshot } from "@/lib/draftFromSnapshot";
import { previewBlocks } from "@/lib/previewBlocks";
import { draftTex } from "@/lib/draftTex";
import { draftFileName } from "@/lib/draftFileName";
import { generate, toPlainText } from "@/lib/resumeTex";
import type { Json } from "@/lib/database.types";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");

const T = "2026-11-01T00:00:00.000Z";
const entry = (id: string, kind: string, title: string | null, org: string | null, extra: Partial<BankEntryRow> = {}): BankEntryRow => ({
  id, kind, title, org, tech: null, dates_text: null, url: null, raw_tex: null, tags: [], created_at: T, ...extra,
});
const bullet = (id: string, entry_id: string, body: string, format = "plain"): BankBulletRow => ({ id, entry_id, body, format, tags: [], source: "import", created_at: T });

function fixture(): { bank: BuilderBank; base: BuilderTemplate; order: string[] } {
  const bank: BuilderBank = {
    entries: [
      entry("mercy", "experience", "Staff Nurse", "Mercy General", { dates_text: "2022 – Present" }),
      entry("clinic", "experience", "Nurse Aide", "Northwind Clinic", { dates_text: "2020 – 2022" }),
      entry("bls", "certification", "BLS", "American Heart Association", { dates_text: "2025" }),
    ],
    bullets: [
      bullet("m0", "mercy", "Precepted 6 new nurses"),
      bullet("m1", "mercy", "Cut charting time 20% with a shared checklist"),
      bullet("c0", "clinic", "Took vitals for 30 patients a shift"),
      bullet("b0", "bls", "Renewed every two years"),
    ],
    skillLines: [{ id: "l0", category: "Clinical", body: "Triage, IV therapy", tags: [], created_at: T }],
  };
  const order = ["Experience", "Certifications", "Skills"];
  const base: BuilderTemplate = {
    id: "tnurse", name: "Nursing", sectionOrder: order,
    baseSelection: { entries: [{ entry_id: "mercy", bullet_ids: ["m0"] }, { entry_id: "bls", bullet_ids: [] }], skill_lines: ["l0"] },
  };
  return { bank, base, order };
}

describe("Update base: what changes", () => {
  it("counts entries, bullets and skill lines added and removed, by id", () => {
    const cur = { entries: [{ entry_id: "mercy", bullet_ids: ["m0"] }, { entry_id: "bls", bullet_ids: [] }], skill_lines: ["l0"] };
    const next = { entries: [{ entry_id: "mercy", bullet_ids: ["m0", "m1"] }, { entry_id: "clinic", bullet_ids: ["c0"] }], skill_lines: [] };
    const c = baseChange(cur, next);
    expect(c).toEqual({ entriesAdded: 1, entriesRemoved: 1, bulletsAdded: 2, bulletsRemoved: 0, skillsAdded: 0, skillsRemoved: 1, reordered: false });
    expect(baseChangeText(c)).toBe("Adds 1 entry and 2 bullets. Removes 1 entry and 1 skill line.");
  });

  it("an order-only change and no change say so", () => {
    const cur = { entries: [{ entry_id: "a", bullet_ids: ["1", "2"] }], skill_lines: [] };
    const swapped = { entries: [{ entry_id: "a", bullet_ids: ["2", "1"] }], skill_lines: [] };
    expect(baseChangeText(baseChange(cur, swapped))).toBe("Only the order changes.");
    expect(baseChangeText(baseChange(cur, cur))).toBe("Nothing changes: this is already the base.");
  });
});

describe("Save as a new base", () => {
  function fakeDb(answers: Record<string, unknown>) {
    const calls: [string, Record<string, unknown>][] = [];
    const db = { rpc: async (fn: string, args: Record<string, unknown>) => (calls.push([fn, args]), { data: answers[fn] ?? null, error: null }) };
    return { db: db as never, calls };
  }
  const base = { entries: [{ entry_id: "mercy", bullet_ids: ["m0"] }], skill_lines: [] };

  it("copies the current base's template under the new name, then sets only the copy's base: exact calls", async () => {
    const { db, calls } = fakeDb({
      add_resume_template: { status: "saved", row: { id: "tnew" }, action_id: "act-add" },
      update_resume_template: { status: "saved", row: { id: "tnew" }, action_id: "act-set" },
    });
    const res = await saveAsNewBase(db, "tnurse", "  ICU nursing ", base, "EXPERIENCE\nStaff Nurse");
    expect(res).toEqual({ status: "saved", templateId: "tnew", actionIds: ["act-add", "act-set"] });
    expect(calls).toEqual([
      ["add_resume_template", { p_source_id: "tnurse", p_name: "ICU nursing" }],
      ["update_resume_template", {
        p_id: "tnew", p_name: null, p_preamble_tex: null, p_header_tex: null, p_skills_open_tex: null, p_section_order: null,
        p_base_selection: base, p_base_text: "EXPERIENCE\nStaff Nurse",
      }],
    ]);
    // The current base is never written.
    expect(calls.some(([, a]) => a.p_id === "tnurse")).toBe(false);
  });

  it("a taken name stops before anything is written to a base", async () => {
    const { db, calls } = fakeDb({ add_resume_template: { status: "invalid", detail: "Another template has that name." } });
    expect(await saveAsNewBase(db, "tnurse", "Nursing", base, "")).toEqual({ status: "invalid", detail: "Another template has that name." });
    expect(calls.map(([fn]) => fn)).toEqual(["add_resume_template"]);
  });

  it("a copy whose base couldn't be set is reported as partial, with the add's action for Undo", async () => {
    const { db } = fakeDb({ add_resume_template: { status: "saved", row: { id: "tnew" }, action_id: "act-add" }, update_resume_template: null });
    expect(await saveAsNewBase(db, "tnurse", "ICU", base, "")).toEqual({ status: "partial", templateId: "tnew", actionIds: ["act-add"] });
  });

  it("Update base still writes the current base in place through update_resume_template (one call, base and text only)", () => {
    const ui = read("components/resume/UseAsBase.tsx");
    expect(ui).toMatch(/bankApi\.updateTemplate\(p\.template, \{ baseSelection: p\.base, baseText: baseTextOf\(p\.selection, p\.template\.sectionOrder\) \}\)/);
    expect(ui).toMatch(/saveAsNewBase\(createClient\(\), p\.template\.id, name, p\.base, baseTextOf\(p\.selection, p\.template\.sectionOrder\)\)/);
  });
});

describe("Reset to base, and its Undo", () => {
  const edited = (d: Draft): Draft => ({ ...d, entries: d.entries.map((e, i) => (i === 0 ? { ...e, bullets: [{ ...e.bullets[0], body: "Typed for this job" }] } : e)), updatedAt: "2026-12-24T10:00:00.000Z" });

  it("resets to the base and keeps the replaced draft", () => {
    const { bank, base } = fixture();
    const mine = edited(draftFromBase(base, bank));
    const { draft, previous } = resetDraftToBase(mine, base, bank, new Date("2026-12-24T11:00:00.000Z"));
    expect(previous).toBe(mine);
    expect(draft.entries[0].bullets[0].body).toBe("Precepted 6 new nurses");
    expect(draft.updatedAt).toBe("2026-12-24T11:00:00.000Z");
  });

  it("Undo brings the previous draft back while the reset draft is untouched, and refuses after an edit", () => {
    const { bank, base } = fixture();
    const mine = edited(draftFromBase(base, bank));
    const { draft, previous } = resetDraftToBase(mine, base, bank, new Date("2026-12-24T11:00:00.000Z"));
    const back = undoDraftReset(draft, draft, previous, new Date("2026-12-24T11:01:00.000Z"));
    expect(back?.entries[0].bullets[0].body).toBe("Typed for this job");
    expect(back?.updatedAt).toBe("2026-12-24T11:01:00.000Z");
    const later = { ...draft, updatedAt: "2026-12-24T11:00:30.000Z" };
    expect(undoDraftReset(later, draft, previous)).toBeNull();
    expect(undoDraftReset({ ...draft, templateId: "other" }, draft, previous)).toBeNull();
  });
});

describe("Start from a saved version", () => {
  const snapshot = {
    sectionOrder: ["Experience", "Certifications", "Skills"],
    entries: [
      { id: "mercy", kind: "experience", title: "Staff Nurse", org: "Mercy General", datesText: "2022 – Present", bullets: [{ id: "m0", body: "Precepted 6 new nurses", format: "plain" }, { body: "Typed for Northwind", format: "plain" }] },
      { id: "clinic", kind: "experience", title: "Nurse Aide", org: "Northwind Clinic", bullets: [{ id: "c0", body: "Took vitals for 30 patients a shift", format: "plain" }] },
    ],
    skillLines: [{ id: "l0", category: "Clinical", body: "Triage, IV therapy" }],
  };

  it("loads the snapshot's exact text into a draft, with Reset to base pointing at the current base", () => {
    const { bank, base, order } = fixture();
    const d = draftFromSnapshot(snapshot as unknown as Json, base, bank)!;
    expect(d.templateId).toBe("tnurse");
    expect(d.entries.map((e) => e.entryId)).toEqual(["mercy", "clinic"]);
    expect(d.entries[0].bullets.map((b) => [b.body, b.bankId, b.origin?.bankId ?? null])).toEqual([
      ["Precepted 6 new nurses", "m0", "m0"],
      ["Typed for Northwind", null, null],
    ]);
    // clinic isn't in the base, so nothing there resets.
    expect(d.entries[1].bullets[0].origin).toBeNull();
    expect(d.skills[0]).toMatchObject({ body: "Triage, IV therapy", bankId: "l0" });
    expect(toSelection(d, bank, order).entries[0].bullets.map((b) => b.body)).toEqual(["Precepted 6 new nurses", "Typed for Northwind"]);
  });

  it("never changes the snapshot it reads, even when the draft is then edited", () => {
    const { bank, base } = fixture();
    const before = JSON.parse(JSON.stringify(snapshot));
    const d = draftFromSnapshot(snapshot as unknown as Json, base, bank)!;
    d.entries[0].bullets[0].body = "Edited in the draft";
    d.entries[0].bullets.pop();
    d.skills.length = 0;
    expect(snapshot).toEqual(before);
  });

  it("a PDF-only row (no selection) gives nothing", () => {
    const { bank, base } = fixture();
    expect(draftFromSnapshot(null, base, bank)).toBeNull();
    expect(draftFromSnapshot([] as unknown as Json, base, bank)).toBeNull();
  });

  it("nothing in the workspace can update a saved snapshot: application_resumes is only ever read or inserted by save_resume_snapshot", () => {
    for (const f of workspaceFiles()) {
      const src = read(f);
      expect(src, f).not.toMatch(/from\("application_resumes"\)[^;]*\.(update|upsert|insert|delete)\(/);
    }
  });
});

describe("Preview and downloads", () => {
  it("the preview's text is exactly toPlainText of the draft", () => {
    const { bank, base, order } = fixture();
    const sel = toSelection(draftFromBase(base, bank), bank, order);
    const blocks = previewBlocks(base, sel);
    expect(blocks.map((b) => b.text).join("\n\n")).toBe(toPlainText(base, sel));
    expect(blocks.map((b) => b.heading)).toEqual(["EXPERIENCE", "CERTIFICATIONS", "SKILLS"]);
    expect(blocks[0].entries[0].lines).toEqual([
      { text: "Staff Nurse | Mercy General | 2022 – Present", bullet: false },
      { text: "Precepted 6 new nurses", bullet: true },
    ]);
  });

  it("a repeated section title and an empty section print once and not at all, as in toPlainText", () => {
    const { bank, base } = fixture();
    const order = ["Experience", "Work Experience", "Projects", "Skills"];
    const sel = toSelection(draftFromBase({ ...base, sectionOrder: order }, bank), bank, order);
    const blocks = previewBlocks({ sectionOrder: order }, sel);
    expect(blocks.map((b) => b.text).join("\n\n")).toBe(toPlainText({ sectionOrder: order }, sel));
    expect(blocks.map((b) => b.heading)).toEqual(["EXPERIENCE", "SKILLS"]);
  });

  it("Download .tex is the same bytes Copy LaTeX copies (one function builds both)", () => {
    const { bank, base, order } = fixture();
    const sel = toSelection(draftFromBase(base, bank), bank, order);
    const t = { preambleTex: "\\documentclass{article}", headerTex: "HEADER", skillsOpenTex: "", sectionOrder: order };
    expect(draftTex(t, sel)).toBe(generate({ preambleTex: t.preambleTex, headerTex: t.headerTex, skillsOpenTex: "", sectionOrder: order }, sel));
    const ui = read("components/resume/ResumeBuilder.tsx");
    const copy = ui.slice(ui.indexOf("const copy = () => {"), ui.indexOf("const updateEntry"));
    expect(copy).toMatch(/const tex = draftTex\(template, selection\);/);
    expect(read("components/resume/DraftPreview.tsx")).toMatch(/draftTex\(template, selection\)/);
    expect(read("components/resume/DraftPreview.tsx")).toMatch(/toPlainText\(template, selection\)/);
  });

  it("file names carry the company and base, never a person's name", () => {
    expect(draftFileName("Northwind Clinic", "ICU nursing", "txt")).toBe("resume-northwind-clinic-icu-nursing.txt");
    expect(draftFileName(null, "Nursing", "tex")).toBe("resume-nursing.tex");
    expect(draftFileName("Café Ñu", "R&D / Lab", "tex")).toBe("resume-cafe-nu-r-d-lab.tex");
  });
});

// ---- The workspace can't reach in-place bank writes ---------------------------------------------

const ENTRIES = ["components/resume/ResumeBuilder.tsx", "app/tabs/applications/[id]/resume/page.tsx", "app/tabs/applications/to-apply/[id]/resume/page.tsx"];

/** Every repo file the tailoring workspace imports, transitively (aliases resolved, packages skipped). */
function workspaceFiles(): string[] {
  const seen = new Set<string>();
  const visit = (rel: string) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const src = read(rel);
    for (const m of src.matchAll(/(?:import|export)[^"']*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
      const spec = m[1] ?? m[2];
      let base: string;
      if (spec.startsWith("@/")) base = spec.slice(2);
      else if (spec.startsWith(".")) base = resolve(`/${dirname(rel)}`, spec).slice(1);
      else continue;
      const hit = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((x) => base + x).find((p) => existsSync(`${ROOT}${p}`) && !p.endsWith("/") && /\.(ts|tsx)$/.test(p));
      if (hit) visit(hit);
    }
  };
  ENTRIES.forEach(visit);
  return [...seen];
}

describe("The tailoring workspace never edits the bank in place", () => {
  it("no file it imports calls update_resume_entry, update_resume_bullet or update_skill_line (only the bank's data layer defines them)", () => {
    const files = workspaceFiles();
    expect(files).toContain("components/resume/UseAsBase.tsx");
    expect(files).toContain("lib/resumeBankData.ts");
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toMatch(/bankApi\.(updateEntry|updateBullet|updateSkillLine)\b/);
      // database.types.ts only declares them; resumeBankData.ts defines the bank screen's calls.
      if (f !== "lib/resumeBankData.ts" && f !== "lib/database.types.ts") expect(src, f).not.toMatch(/update_resume_entry|update_resume_bullet|update_skill_line/);
    }
  });
});
