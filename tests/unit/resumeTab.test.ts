// The Resume tab (app/tabs/resume): its sections, the builder's base mode (owner kind 'base'),
// and where the bank and Settings › Resumes moved. Fixtures are synthetic; real resumes never
// enter the repo.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BankBulletRow, BankEntryRow } from "@/lib/resumeBank";
import {
  adoptDraft,
  BASE_DRAFT_PREFIX,
  baseCopyToast,
  baseFromDraft,
  baseState,
  carryDrafts,
  draftFromBase,
  draftKey,
  isJobOwner,
  latestDraft,
  pickKey,
  toSelection,
  type BuilderBank,
  type BuilderTemplate,
  type Draft,
} from "@/lib/resumeBuilder";
import { RESUME_SECTIONS, resumeHref, resumeSection } from "@/lib/resumeTab";
import { ARCHIVABLE } from "@/lib/tabs";
import { generate } from "@/lib/resumeTex";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");

const T = "2026-11-01T00:00:00.000Z";
const entry = (id: string, kind: string, title: string | null, org: string | null): BankEntryRow => ({
  id, kind, title, org, tech: null, dates_text: null, url: null, raw_tex: null, tags: [], created_at: T,
});
const bullet = (id: string, entry_id: string, body: string): BankBulletRow => ({ id, entry_id, body, format: "plain", tags: [], source: "import", created_at: T });

function fixture(): { bank: BuilderBank; swe: BuilderTemplate } {
  const bank: BuilderBank = {
    entries: [entry("acme", "experience", "Engineer", "Acme"), entry("beta", "experience", "Intern", "Beta")],
    bullets: [bullet("a0", "acme", "Cut latency 40% on the API"), bullet("a1", "acme", "Built a queue for 12 teams"), bullet("b0", "beta", "Shipped a parser")],
    skillLines: [{ id: "l0", category: "Languages", body: "Go, Python", tags: [], created_at: T }],
  };
  const swe: BuilderTemplate = {
    id: "tswe", name: "SWE", sectionOrder: ["Experience", "Technical Skills"],
    baseSelection: { entries: [{ entry_id: "acme", bullet_ids: ["a0"] }, { entry_id: "beta", bullet_ids: ["b0"] }], skill_lines: ["l0"] },
  };
  return { bank, swe };
}

/** A Map-backed Storage. */
function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m,
  };
}

describe("The Resume tab", () => {
  it("has Base, Bank, Templates and Files & prompt, picked with ?tab= (Base when missing or unknown)", () => {
    expect(RESUME_SECTIONS.map((s) => s.tab)).toEqual(["base", "bank", "templates", "files"]);
    expect(resumeSection("bank")).toBe("bank");
    expect(resumeSection("files")).toBe("files");
    expect(resumeSection(undefined)).toBe("base");
    expect(resumeSection("nope")).toBe("base");
  });

  it("is a tab of Recruiting and always on: not archivable, and the switch always offers it", () => {
    expect(ARCHIVABLE.map((t) => t.key as string)).not.toContain("resume");
    const rec = read("app/tabs/recruiting/Recruiting.tsx");
    // Unconditional (no archive check), after Interviews.
    expect(rec).toMatch(/\{ value: RESUME_TAB, label: "Resume" \},\n\s+\];/);
    expect(rec).toMatch(/<ResumeTab switcher=\{switcher\} \/>/);
    expect(read("app/tabs/recruiting/page.tsx")).toMatch(/tab === RESUME_TAB \? "resume"/);
    // No separate card on the TALOS page any more: Recruiting's card leads there.
    expect(read("app/tabs/page.tsx")).not.toMatch(/title="Resume"|resume_bullets/);
  });

  it("resumeHref puts Resume in Recruiting, with the section and template in the URL", () => {
    expect(resumeHref()).toBe("/tabs/recruiting?tab=resume");
    expect(resumeHref("bank")).toBe("/tabs/recruiting?tab=resume&section=bank");
    expect(resumeHref("base", "a b/c")).toBe("/tabs/recruiting?tab=resume&section=base&template=a+b%2Fc");
    // The old address redirects, keeping the section it named.
    const old = read("app/tabs/resume/page.tsx");
    expect(old).toMatch(/redirect\(resumeHref\(resumeSection\(tab\), typeof template === "string" \? template : null\)\)/);
  });

  it("(R1 #4) while a section's full-screen editor is open, the header and switch aren't rendered behind it", () => {
    const tab = read("app/tabs/resume/ResumeTab.tsx");
    expect(tab).toMatch(/\{!fullScreen && \(\n\s+<>\n\s+<ScreenHeader title="Recruiting" back="\/tabs" \/>\n\s+\{switcher\}/);
    expect(tab).toMatch(/<BaseBuilder templateId=\{template\} onFullScreen=\{setFullScreen\} \/>/);
    expect(tab).toMatch(/<FilesAndPrompt onFullScreen=\{setFullScreen\} \/>/);
    expect(read("components/resume/FilesAndPrompt.tsx")).toMatch(/onFullScreen\?\.\(covering\);/);
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).toMatch(/const covering = !!\(editing && editingEntry\);/);
    // Both tell the tab when they unmount, so the switch comes back.
    expect(ui).toMatch(/useEffect\(\(\) => \(\) => onFullScreen\?\.\(false\), \[onFullScreen\]\);/);
  });

  it("(R1 #5) Copy as prompt's empty-base warning opens Base on the template it names", () => {
    expect(read("components/resume/CopyPrompt.tsx")).toMatch(/<Link href=\{baseHref\(chosen\.id\)\}>Resume › Base<\/Link>/);
  });

  it("the section and Base's template live in the URL, and links between sections go through it", () => {
    const tab = read("app/tabs/resume/ResumeTab.tsx");
    expect(tab).toMatch(/resumeSection\(params\.get\("section"\)\)/);
    expect(tab).toMatch(/q\.set\("tab", RESUME_TAB\);\n\s+q\.set\("section", t\);/);
    expect(tab).toMatch(/<BaseBuilder templateId=\{template\}/);
    expect(tab).toMatch(/<ResumeBank part="templates" \/>/);
    expect(tab).toMatch(/<FilesAndPrompt/);
    expect(read("components/resume/UseAsBase.tsx")).toMatch(/baseHref = \(templateId: string\) => resumeHref\("base", templateId\)/);
  });

  it("Settings › Resumes only links to the tab now, and its editors moved to Files & prompt", () => {
    const settings = read("app/settings/resumes/page.tsx");
    for (const t of ["base", "bank", "templates", "files"]) expect(settings).toContain(`href={resumeHref("${t}")}`);
    expect(settings).not.toMatch(/FullScreenEditor|usePromptSources|DownloadAllResumes/);
    const files = read("components/resume/FilesAndPrompt.tsx");
    expect(files).toMatch(/<PromptEditor /);
    expect(read("components/resume/PromptEditor.tsx")).toMatch(/resumeApi\.setPrompt/);
    // The tailor screen's Copy as prompt opens the same editor.
    expect(read("components/resume/CopyPrompt.tsx")).toMatch(/<PromptEditor /);
    expect(files).toMatch(/resumeApi\.setBaseText\(b, t\)/);
    expect(files).toMatch(/<DownloadAllResumes \/>/);
    expect(files).toMatch(/<PurgeRemovedResumes \/>/);
    expect(read("components/resume/CopyPrompt.tsx")).not.toContain("/settings/resumes");
  });

  it("nothing links to the old bank route, and the bank's templates slot points to Base", () => {
    for (const f of ["components/resume/ResumeBuilder.tsx", "components/resume/ResumeBank.tsx", "app/tabs/recruiting/ApplicationsScreen.tsx", "app/settings/resumes/page.tsx"])
      expect(read(f), f).not.toContain("/tabs/applications/resume-bank");
    const bank = read("components/resume/ResumeBank.tsx");
    expect(bank).toMatch(/<BaseLink t=\{t\} \/>/);
    expect(bank).not.toMatch(/BaseFromBuilder|ScreenHeader/);
  });

  it("#X62 the tab's code logs nothing and never renders HTML", () => {
    for (const f of ["app/tabs/resume/page.tsx", "app/tabs/resume/ResumeTab.tsx", "lib/resumeTab.ts", "components/resume/FilesAndPrompt.tsx"]) {
      expect(read(f), f).not.toMatch(/console\.(log|error|warn|info)/);
      expect(read(f), f).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
    }
  });
});

describe("Base mode (owner kind 'base')", () => {
  it("drafts are stored per template under their own key, apart from every job's drafts", () => {
    expect(isJobOwner({ kind: "base" })).toBe(false);
    expect(isJobOwner({ kind: "application", id: "a1" })).toBe(true);
    expect(draftKey({ kind: "base" }, "tswe")).toBe(`${BASE_DRAFT_PREFIX}tswe`);
    expect(draftKey({ kind: "base" }, "tswe")).toBe("talos.resumeBaseDraft:tswe");
    expect(draftKey({ kind: "base" }, "taiml")).not.toBe(draftKey({ kind: "base" }, "tswe"));
    expect(pickKey({ kind: "base" })).toBe("talos.resumeBuilderBase:base");
    // The job keys are unchanged.
    expect(draftKey({ kind: "application", id: "a1" }, "tswe")).toBe("talos.resumeDraft:application:a1:tswe");
    expect(pickKey({ kind: "reminder", id: "r1" })).toBe("talos.resumeBuilderBase:reminder:r1");
  });

  it("the newest Tailor draft and carrying drafts over never pick up the base draft", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank, new Date("2026-11-02T00:00:00.000Z"));
    const newer = { ...d, updatedAt: "2026-11-05T00:00:00.000Z" };
    const s = store({
      [draftKey({ kind: "base" }, "tswe")]: JSON.stringify({ draft: newer, company: "" }),
      [draftKey({ kind: "application", id: "a1" }, "tswe")]: JSON.stringify({ draft: d, company: "Ramp" }),
    });
    expect(latestDraft(s, "tswe")).toMatchObject({ company: "Ramp", owner: { kind: "application", id: "a1" } });
    expect(carryDrafts(s, [{ kind: "reminder", id: "r1" }], { kind: "application", id: "a2" })).toBe(0);
    expect([...s.m.keys()].filter((k) => k.startsWith(BASE_DRAFT_PREFIX))).toHaveLength(1);
  });

  it("baseState says whether the draft is the saved base, and counts what Save as base would leave out", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    expect(baseState(d, bank, swe)).toEqual({ saved: true, leftOut: 0, duplicates: 0 });
    // Swapped to another bank version: savable, but not what's saved.
    const swapped: Draft = { ...d, entries: d.entries.map((e, i) => (i === 0 ? { ...e, bullets: [{ ...e.bullets[0], body: "Built a queue for 12 teams", bankId: "a1" }] } : e)) };
    expect(baseState(swapped, bank, swe)).toEqual({ saved: false, leftOut: 0, duplicates: 0 });
    // Reordered entries are a change too.
    expect(baseState({ ...d, entries: [d.entries[1], d.entries[0]] }, bank, swe).saved).toBe(false);
    // A typed bullet the bank doesn't hold is left out.
    const typed: Draft = { ...d, entries: d.entries.map((e, i) => (i === 1 ? { ...e, bullets: [...e.bullets, { key: "x", body: "Never saved", format: "plain", bankId: null, origin: null }] } : e)) };
    expect(baseState(typed, bank, swe)).toEqual({ saved: false, leftOut: 1, duplicates: 0 });
  });

  it("(R1 #1, R2 #1 #7-#10) a Base draft is stored only once changed; otherwise it follows the saved base and bank", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    // A change makes the draft local; following resets it and drops the stored copy.
    expect(ui).toMatch(/dirty\.current = true;\n\s+local\.current = true;\n\s+setDraft\(\(d\) => \(\{ \.\.\.f\(d\)/);
    expect(ui).toMatch(/const followBase = useCallback\(\(t: BuilderTemplate, from: Bank\) => \{\n\s+dirty\.current = false;\n\s+local\.current = false;\n\s+forgetBaseDraft\(t\.id\);\n\s+if \(!editingNow\.current\) setDraft\(draftFromBase\(t, from\)\);/);
    // The job autosave is as it was: after each change, on the draft, the owner and the company only (R2 #9).
    expect(ui).toMatch(/if \(!dirty\.current\) return;\n\s+setStored\(storeDraft\(owner, \{ draft, company: job\?\.company \?\? "" \}\)\);\n\s+\}, \[draft, owner, job\?\.company\]\);/);
    // Rebuilt only while following, never while the bullet editor is open (R2 #8), and only when it differs.
    expect(ui).toMatch(/if \(isJobOwner\(owner\) \|\| local\.current \|\| editing\) return;/);
    expect(ui).toMatch(/setDraft\(\(d\) => \(same\(d\) \? d : next\)\);\n\s+\}, \[owner, template, bank, editing\]\);/);
    // Start over in Base follows again (R2 #10); a job's start over still saves its draft.
    const start = ui.slice(ui.indexOf("const startOver = () => {"), ui.indexOf("const startOver = () => {") + 200);
    expect(start).toMatch(/if \(isJobOwner\(owner\)\) change\(\(\) => draftFromBase\(template, bank\)\);\n\s+else followBase\(template, bank\);/);
    // Another tab dropping its Base draft makes this one follow too, after re-reading the bank and
    // templates (R2 #7, R3 #7), and only if the key is still gone (R3 robustness); an older event changes nothing.
    expect(ui).toMatch(/if \(e\.key === key && e\.newValue === null && !isJobOwner\(owner\)\) \{\n\s+if \(loadDraft\(owner, template\.id\)\) return;\n\s+dirty\.current = false;\n\s+local\.current = false;\n[\s\S]{0,300}?if \(!editingNow\.current\) setDraft\(draftFromBase\(template, bank\)\);\n\s+dataChanged\(\);/);
    // (R4 #13) the dropped draft is replaced at once, before the re-read, so a failed re-read can't bring it back.
    // A follow never replaces the draft under an open bullet editor (R3 #8).
    expect(ui).toMatch(/if \(!editingNow\.current\) setDraft\(draftFromBase\(t, from\)\);/);
    // A Save as base that finishes after leaving Base, or under a newer stored draft, touches nothing (R3 #12);
    // a draft with a second copy of a bullet keeps showing it (R3 #3).
    const rebase = ui.slice(ui.indexOf("const rebase = "), ui.indexOf("const layout = "));
    expect(rebase).toMatch(/if \(!alive\.current \|\|/);
    expect(rebase).toMatch(/if \(kept && kept\.draft\.updatedAt > s\.draft\.updatedAt\) return;/);
    expect(rebase).toMatch(/\.duplicates\) return;/);
    expect(ui).toMatch(/if \(theirs\.draft\.updatedAt > draftNow\.current\.updatedAt\) local\.current = true;/);
    // Local only when something is stored; a job's builder always is.
    expect(ui).toMatch(/useState\(\(\) => isJobOwner\(owner\) \|\| !!loadDraft\(owner, template\.id\)\)/);
    expect(read("lib/resumeBuilderData.ts")).toMatch(/localStorage\.removeItem\(draftKey\(\{ kind: "base" \}, templateId\)\)/);
    // After an Undo of a swap the saved base is the original again: a following draft rebuilt
    // from it is the saved base, while the swapped one isn't.
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    const swapped: Draft = { ...d, entries: d.entries.map((e, i) => (i === 0 ? { ...e, bullets: [{ ...e.bullets[0], body: "Built a queue for 12 teams", bankId: "a1" }] } : e)) };
    expect(baseState(swapped, bank, swe).saved).toBe(false);
    expect(baseState(draftFromBase(swe, bank), bank, swe).saved).toBe(true);
    // A bank edit to a base bullet: the old draft's text no longer matches (so it would read as
    // unsaved), and a rebuild picks up the bank's new text.
    const edited = { ...bank, bullets: bank.bullets.map((x) => (x.id === "a0" ? { ...x, body: "Cut latency 45% on the API" } : x)) };
    expect(baseState(d, edited, swe).saved).toBe(false);
    expect(draftFromBase(swe, edited).entries[0].bullets[0].body).toBe("Cut latency 45% on the API");
  });

  it("(R2 #3) a second copy of a base bullet isn't the saved base, so the status says so", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    const twice: Draft = { ...d, entries: d.entries.map((e, i) => (i === 0 ? { ...e, bullets: [...e.bullets, { ...e.bullets[0], key: "copy" }] } : e)) };
    expect(baseState(twice, bank, swe)).toEqual({ saved: false, leftOut: 0, duplicates: 1 });
    const line: Draft = { ...d, skills: [...d.skills, { ...d.skills[0], key: "copy" }] };
    expect(baseState(line, bank, swe)).toEqual({ saved: false, leftOut: 0, duplicates: 1 });
    expect(baseState(d, bank, swe).duplicates).toBe(0);
  });

  it("(R2 #11) Start from it resets bullets to the current base, and others get no reset target", () => {
    const { bank, swe } = fixture();
    // A job draft made when the base used a1 (its origin), with a0 still as it was and a typed one.
    const job = draftFromBase({ ...swe, baseSelection: { entries: [{ entry_id: "acme", bullet_ids: ["a1", "a0"] }], skill_lines: ["l0"] } }, bank);
    job.entries[0].bullets[0] = { ...job.entries[0].bullets[0], body: "Tailored", format: "plain", bankId: null };
    job.entries[0].bullets.push({ key: "typed", body: "New", format: "plain", bankId: null, origin: null });
    const adopted = adoptDraft(job, swe, bank);
    // a1 isn't in the current base: no reset target. a0 is: resets to the base's a0.
    expect(adopted.entries[0].bullets.map((b) => b.origin?.bankId ?? null)).toEqual([null, "a0", null]);
    expect(adopted.entries[0].bullets.map((b) => b.body)).toEqual(["Tailored", "Cut latency 40% on the API", "New"]);
    expect(adopted.skills[0].origin?.bankId).toBe("l0");
    expect(adopted.templateId).toBe("tswe");
    expect(read("components/resume/ResumeBuilder.tsx")).toMatch(/onUse=\{\(d\) => \(change\(\(\) => adoptDraft\(d, template, bank\)\), setOpen\(null\)\)\}/);
  });

  it("rebuilding the draft from what Save as base wrote keeps the same resume, with no edits left", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    const swapped: Draft = { ...d, entries: d.entries.map((e, i) => (i === 0 ? { ...e, bullets: [{ ...e.bullets[0], body: "Built a queue for 12 teams", bankId: "a1" }] } : e)) };
    const { base, leftOut } = baseFromDraft(swapped, bank, swe.sectionOrder, () => "");
    expect(leftOut).toEqual([]);
    const next = draftFromBase({ ...swe, baseSelection: base }, bank);
    expect(toSelection(next, bank, swe.sectionOrder)).toEqual(toSelection(swapped, bank, swe.sectionOrder));
    expect(baseState(next, bank, { ...swe, baseSelection: base })).toEqual({ saved: true, leftOut: 0, duplicates: 0 });
    expect(next.entries[0].bullets[0].origin?.bankId).toBe("a1");
  });

  it("Copy LaTeX copies the base and saves no snapshot; the skills opening goes into generate() as for a job", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    const copy = ui.slice(ui.indexOf("const copy = () => {"), ui.indexOf("const updateEntry"));
    const guard = copy.indexOf("if (!isJobOwner(owner) || !job) {");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(copy.indexOf("saveSnapshot("));
    expect(copy.slice(guard, copy.indexOf("saveSnapshot("))).toMatch(/showToast\(\{ text: baseCopyToast\(clipboard\) \}\);\n\s+return;/);
    expect(copy).toMatch(/skillsOpenTex: template\.skillsOpenTex/);
    expect(baseCopyToast(true)).toBe("Copied · the base resume, not saved with any application");
    expect(baseCopyToast(false)).toBe("Ready to copy · the base resume, not saved with any application");
    // saveSnapshot only takes a job, so base mode can't reach it.
    expect(read("lib/resumeBuilderData.ts")).toMatch(/export async function saveSnapshot\(owner: JobOwner,/);
    const tex = generate(
      { preambleTex: "\\documentclass{article}", headerTex: "", skillsOpenTex: "\\section{Skills}\\begin{custom}", sectionOrder: ["Technical Skills"] },
      { sectionOrder: ["Technical Skills"], entries: [], skillLines: [{ category: "Languages", body: "Go" }] },
    );
    expect(tex).toContain("\\begin{custom}");
  });

  it("Save as base writes base_selection and base_text through the same confirm, and the job-only parts are left out", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).toMatch(/<UseAsBase template=\{template\} draft=\{draft\} label="Save as base" onSaved=\{rebase\} \/>/);
    // The rebuild happens only when nothing was left out, for the template saved, and on the draft that was saved.
    const rebase = ui.slice(ui.indexOf("const rebase = "), ui.indexOf("const layout = "));
    expect(rebase).toMatch(/s\.leftOut \|\| s\.template\.id !== template\.id \|\| draftNow\.current !== s\.draft\) return;/);
    expect(rebase).toMatch(/followBase\(\{ \.\.\.s\.template, baseSelection: s\.base \}, s\.bank\);/);
    // Copy as prompt and the job header only render with a job.
    expect(ui).toMatch(/\{job \? \(\n\s+<>[\s\S]*<CopyPrompt target=\{job\} \/>/);
    expect(ui).toMatch(/if \(!job\) return layout;/);
    // The Base section's builder is given no job and the base owner.
    expect(ui).toMatch(/const BASE_OWNER: DraftOwner = \{ kind: "base" \};/);
    expect(ui).toMatch(/<Builder key=\{templateId \?\? ""\} owner=\{BASE_OWNER\} job=\{null\}/);
    // The application and to-apply pages still open the job builder.
    expect(read("app/tabs/applications/[id]/resume/page.tsx")).toMatch(/<ResumeBuilder kind="application"/);
    expect(read("app/tabs/applications/to-apply/[id]/resume/page.tsx")).toMatch(/<ResumeBuilder kind="reminder"/);
  });
});
