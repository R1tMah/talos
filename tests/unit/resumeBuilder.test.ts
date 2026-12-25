// Resume Studio, slice 3: the builder's pure half (lib/resumeBuilder), plus static checks on the
// migration and the builder's code. Test names carry the spec's numbers (O44, B45-B53, K54-K55,
// K57, D67, X59-X64) where they map. Fixtures are synthetic; real resumes never enter the repo.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BankBulletRow, BankEntryRow } from "@/lib/resumeBank";
import {
  addEntry,
  carryDrafts,
  entryNeighbour,
  moveEntry,
  sectionGroups,
  bankBulletFor,
  baseFromDraft,
  baseTextOf,
  bulletEdited,
  canSaveToBank,
  copyToast,
  countText,
  counts,
  draftFromBase,
  draftKey,
  editorFinish,
  editorStart,
  latestDraft,
  pickKey,
  readStoredDraft,
  sameProposal,
  toggleMode,
  toSelection,
  type BuilderBank,
  type BuilderTemplate,
  type Draft,
  type KeyStore,
  type KeyStoreRW,
} from "@/lib/resumeBuilder";
import { copyLatexBlockers, generate, texHash } from "@/lib/resumeTex";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");

const T = "2026-11-01T00:00:00.000Z";
const entry = (id: string, kind: string, title: string | null, org: string | null, extra: Partial<BankEntryRow> = {}): BankEntryRow => ({
  id, kind, title, org, tech: null, dates_text: null, url: null, raw_tex: null, tags: [], created_at: T, ...extra,
});
const bullet = (id: string, entry_id: string, body: string, tags: string[], format = "latex"): BankBulletRow => ({
  id, entry_id, body, format, tags, source: "import", created_at: T,
});

function fixture(): { bank: BuilderBank; swe: BuilderTemplate; aiml: BuilderTemplate; order: string[] } {
  const bank: BuilderBank = {
    entries: [
      entry("edu", "education", null, null, { raw_tex: "\\resumeSubheading{Example University}{2022 -- 2026}{B.S.}{}" }),
      entry("acme", "experience", "Engineer", "Acme", { dates_text: "May 2025 – Aug 2025" }),
      entry("beta", "experience", "Intern", "Beta", { dates_text: "2024" }),
      entry("talos", "project", "Talos", null, { tech: "Next.js", dates_text: "2026" }),
    ],
    bullets: [
      bullet("a0", "acme", "Cut p99 latency 40\\% on the Go API", ["swe"]),
      bullet("a1", "acme", "Trained a ranking model on \\textbf{C++} features", ["aiml"]),
      bullet("a2", "acme", "Built a queue for 12 teams", ["swe", "aiml"]),
      bullet("b0", "beta", "Shipped parsing across lines", ["swe"]),
      bullet("t0", "talos", "Personal OS with a bullet bank", ["aiml"]),
      bullet("t1", "talos", "Weekly email digest", []),
    ],
    skillLines: [
      { id: "l0", category: "Languages", body: "Go, C++, Python", tags: ["swe"], created_at: T },
      { id: "l1", category: "Languages", body: "Python, CUDA", tags: ["aiml"], created_at: T },
    ],
  };
  const order = ["Education", "Experience", "Projects", "Technical Skills"];
  const swe: BuilderTemplate = {
    id: "tswe", name: "SWE", sectionOrder: order,
    baseSelection: { entries: [{ entry_id: "edu", bullet_ids: [] }, { entry_id: "acme", bullet_ids: ["a2", "a0"] }, { entry_id: "beta", bullet_ids: ["b0"] }], skill_lines: ["l0"] },
  };
  const aiml: BuilderTemplate = {
    id: "taiml", name: "AI/ML", sectionOrder: order,
    baseSelection: { entries: [{ entry_id: "acme", bullet_ids: ["a1"] }, { entry_id: "talos", bullet_ids: ["t0"] }], skill_lines: ["l1"] },
  };
  return { bank, swe, aiml, order };
}

const preamble = { preambleTex: "\\documentclass{article}", headerTex: "\\begin{center}Alex Example · alex@example.com · 555-0100\\end{center}" };

describe("Builder (B45-B53)", () => {
  it("#B45 opening the builder shows the chosen base's entries and bullets in order", () => {
    const { bank, swe, aiml } = fixture();
    const d = draftFromBase(swe, bank);
    expect(d.entries.map((e) => e.entryId)).toEqual(["edu", "acme", "beta"]);
    expect(d.entries[1].bullets.map((b) => b.bankId)).toEqual(["a2", "a0"]);
    expect(d.skills.map((l) => l.body)).toEqual(["Go, C++, Python"]);
    expect(draftFromBase(aiml, bank).entries.map((e) => e.entryId)).toEqual(["acme", "talos"]);
  });

  it("#B45 ids the bank no longer has are skipped, and a bullet under another entry is not pulled in", () => {
    const { bank, swe } = fixture();
    const t = { ...swe, baseSelection: { entries: [{ entry_id: "gone", bullet_ids: [] }, { entry_id: "acme", bullet_ids: ["b0", "zz", "a0"] }], skill_lines: ["nope"] } };
    const d = draftFromBase(t, bank);
    expect(d.entries.map((e) => e.entryId)).toEqual(["acme"]);
    expect(d.entries[0].bullets.map((b) => b.bankId)).toEqual(["a0"]);
    expect(d.skills).toEqual([]);
  });

  it("#B46 editing a bullet changes only the working copy, and Reset to base restores it", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    const b = d.entries[1].bullets[1];
    const edited = { ...b, body: "Cut p99 latency 45% on the Go API", format: "plain" as const };
    expect(bulletEdited(b)).toBe(false);
    expect(bulletEdited(edited)).toBe(true);
    // The bank row is untouched.
    expect(bank.bullets.find((x) => x.id === "a0")!.body).toBe("Cut p99 latency 40\\% on the Go API");
    const reset = { ...edited, body: edited.origin!.body, format: edited.origin!.format, bankId: edited.origin!.bankId };
    expect(bulletEdited(reset)).toBe(false);
    expect(reset.body).toBe(b.body);
  });

  it("#B47 Swap version lists the other bank bullets under that entry and replaces only that bullet", () => {
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const acme = d.entries[1];
    const current = bankBulletFor(acme.bullets[0], "acme", bank)!;
    const others = bank.bullets.filter((x) => x.entry_id === "acme" && x.id !== current.id).map((x) => x.id);
    expect(others).toEqual(["a0", "a1"]);
    const a1 = bank.bullets.find((x) => x.id === "a1")!;
    const swapped: Draft = { ...d, entries: d.entries.map((e) => (e === acme ? { ...e, bullets: [{ ...e.bullets[0], body: a1.body, format: "latex", bankId: "a1" }, e.bullets[1]] } : e)) };
    const sel = toSelection(swapped, bank, order);
    expect(sel.entries[1].bullets.map((b) => b.id)).toEqual(["a1", "a0"]);
    expect(sel.entries[2]).toEqual(toSelection(d, bank, order).entries[2]);
  });

  it("#B48 adding an entry from the bank adds it with the bullets tagged for the current base, else all of them", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    const talos = bank.entries.find((e) => e.id === "talos")!;
    const withAiml = addEntry(d, talos, bank, "aiml");
    expect(withAiml.entries.at(-1)!.bullets.map((b) => b.bankId)).toEqual(["t0"]);
    const withSwe = addEntry(d, talos, bank, "swe");
    expect(withSwe.entries.at(-1)!.bullets.map((b) => b.bankId)).toEqual(["t0", "t1"]);
    // An experience goes after the last experience, not at the end.
    const gamma = entry("gamma", "experience", "SRE", "Gamma");
    const withGamma = addEntry(withAiml, gamma, bank, "swe");
    expect(withGamma.entries.map((e) => e.entryId)).toEqual(["edu", "acme", "beta", "gamma", "talos"]);
  });

  it("#B49 reordering entries changes the output order", () => {
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const swappedOrder = { ...d, entries: [d.entries[0], d.entries[2], d.entries[1]] };
    const a = generate({ ...preamble, sectionOrder: order }, toSelection(d, bank, order));
    const b = generate({ ...preamble, sectionOrder: order }, toSelection(swappedOrder, bank, order));
    expect(a.indexOf("{Acme}")).toBeLessThan(a.indexOf("{Beta}"));
    expect(b.indexOf("{Beta}")).toBeLessThan(b.indexOf("{Acme}"));
  });

  it("#B50 the count line shows bullets and words, and makes no fit claim", () => {
    const { bank, swe, order } = fixture();
    const c = counts(toSelection(draftFromBase(swe, bank), bank, order), order);
    expect(c.bullets).toBe(3);
    expect(c.words).toBeGreaterThan(10);
    expect(countText({ bullets: 14, words: 410 })).toBe("14 bullets · 410 words");
    expect(countText({ bullets: 1, words: 1 })).toBe("1 bullet · 1 word");
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).not.toMatch(/fits|one page|page fit|too long/i);
  });

  it("#B50 the header (contact details) never counts as words", () => {
    const { bank, swe, order } = fixture();
    const sel = toSelection(draftFromBase(swe, bank), bank, order);
    expect(baseTextOf(sel, order)).not.toMatch(/alex@example|555-0100/);
  });

  it("#B51 the draft survives a refresh and stays on the device (a stored draft reads back the same)", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    const edited: Draft = { ...d, entries: d.entries.map((e, i) => (i === 1 ? { ...e, bullets: [{ ...e.bullets[0], body: "Typed", format: "plain" }] } : e)) };
    const raw = JSON.stringify({ draft: edited, company: "Ramp" });
    expect(readStoredDraft(raw, "tswe")).toEqual({ draft: edited, company: "Ramp" });
    expect(readStoredDraft(raw, "taiml")).toBeNull();
    expect(readStoredDraft("{not json", "tswe")).toBeNull();
    expect(readStoredDraft(JSON.stringify({ draft: { ...edited, v: 2 } }), "tswe")).toBeNull();
    expect(draftKey({ kind: "reminder", id: "r1" }, "tswe")).toBe("talos.resumeDraft:reminder:r1:tswe");
    // Stored on the device only: the builder's data layer writes the draft to localStorage, never the server.
    const data = read("lib/resumeBuilderData.ts");
    expect(data).toMatch(/localStorage\.setItem\(draftKey/);
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).not.toMatch(/\.rpc\(|\.from\(/);
  });

  it("#B52 Copy LaTeX saves the frozen selection: exact text and format, entry fields and skill lines", async () => {
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const typed: Draft = { ...d, entries: d.entries.map((e, i) => (i === 2 ? { ...e, bullets: [{ ...e.bullets[0], body: "Shipped 50% more", format: "plain" }] } : e)) };
    const sel = toSelection(typed, bank, order);
    expect(sel.sectionOrder).toEqual(order);
    expect(sel.entries[1]).toMatchObject({ id: "acme", kind: "experience", title: "Engineer", org: "Acme", datesText: "May 2025 – Aug 2025" });
    expect(sel.entries[1].bullets).toEqual([
      { id: "a2", body: "Built a queue for 12 teams", format: "latex" },
      { id: "a0", body: "Cut p99 latency 40\\% on the Go API", format: "latex" },
    ]);
    // A typed bullet has no bank id: its text is the record.
    expect(sel.entries[2].bullets).toEqual([{ body: "Shipped 50% more", format: "plain" }]);
    expect(sel.skillLines).toEqual([{ id: "l0", category: "Languages", body: "Go, C++, Python" }]);
    expect(sel.entries[0].rawTex).toContain("Example University");
    // The same draft gives the same tex and hash (so a second copy saves nothing); a change gives a new one.
    const t1 = generate({ ...preamble, sectionOrder: order }, sel);
    const t2 = generate({ ...preamble, sectionOrder: order }, toSelection(typed, bank, order));
    expect(await texHash(t1)).toBe(await texHash(t2));
    const changed = generate({ ...preamble, sectionOrder: order }, toSelection(d, bank, order));
    expect(await texHash(changed)).not.toBe(await texHash(t1));
    expect(t1).toContain("Shipped 50\\% more");
  });

  it("#B52 Copy LaTeX builds the file from the frozen selection, copies it on the tap, then saves it with its hash", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    const copy = ui.slice(ui.indexOf("const copy = () => {"), ui.indexOf("const updateEntry"));
    expect(copy).toMatch(/if \(blockers\.length \|\| unconfigured\) return;/);
    expect(copy.indexOf("generate(")).toBeLessThan(copy.indexOf("navigator.clipboard"));
    expect(copy).toMatch(/saveSnapshot\(owner, template\.id, frozen, tex\)/);
    expect(copyToast("Ramp", "saved", true)).toBe("Copied · saved with Ramp");
    expect(copyToast("Ramp", "exists", true)).toBe("Copied · already saved with Ramp");
    const data = read("lib/resumeBuilderData.ts");
    expect(data).toMatch(/const hash = await texHash\(tex\);/);
    expect(data).toMatch(/rpc\("save_resume_snapshot"/);
  });

  it("#B53 changing the bank later leaves a frozen selection (and its tex) unchanged", () => {
    const { bank, swe, order } = fixture();
    const sel = toSelection(draftFromBase(swe, bank), bank, order);
    const frozen = JSON.parse(JSON.stringify(sel));
    const tex = generate({ ...preamble, sectionOrder: order }, sel);
    // Edit and delete bank rows afterwards.
    bank.bullets[0].body = "Rewritten in the bank";
    bank.entries[1].title = "Renamed";
    bank.bullets.splice(2, 1);
    expect(sel).toEqual(frozen);
    expect(generate({ ...preamble, sectionOrder: order }, sel)).toBe(tex);
  });

  it("#O44 a raw bullet with unbalanced braces in the draft blocks Copy LaTeX, with a message", () => {
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const bad: Draft = { ...d, entries: d.entries.map((e, i) => (i === 1 ? { ...e, bullets: [{ ...e.bullets[0], body: "\\textbf{oops", format: "latex" }] } : e)) };
    const blockers = copyLatexBlockers(toSelection(bad, bank, order), order);
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toMatchObject({ entryIndex: 1, bulletIndex: 0 });
    expect(copyLatexBlockers(toSelection(d, bank, order), order)).toEqual([]);
  });
});

describe("Bullet editor (O41, O42)", () => {
  it("Edit opens on the plain text of a raw bullet that uses only known escapes", () => {
    expect(editorStart({ body: "Cut p99 latency 40\\% on the Go API", format: "latex" })).toEqual({ mode: "plain", text: "Cut p99 latency 40% on the Go API", refusal: null });
    expect(editorStart({ body: "typed & plain", format: "plain" })).toEqual({ mode: "plain", text: "typed & plain", refusal: null });
  });

  it("a raw bullet with a macro opens as Raw LaTeX, with the refusal message", () => {
    const s = editorStart({ body: "Trained on \\textbf{C++}", format: "latex" });
    expect(s.mode).toBe("raw");
    expect(s.refusal).toMatch(/textbf/);
  });

  it("the Raw LaTeX toggle escapes plain text, and refuses raw → plain on a macro", () => {
    expect(toggleMode("plain", "40% & up")).toEqual({ ok: true, mode: "raw", text: "40\\% \\& up" });
    expect(toggleMode("raw", "40\\% \\& up")).toEqual({ ok: true, mode: "plain", text: "40% & up" });
    const no = toggleMode("raw", "\\emph{x}");
    expect(no.ok).toBe(false);
  });

  it("Done with no change keeps the bullet exactly as it was; a change saves the typed text", () => {
    const raw = { body: "Cut p99 latency 40\\% on the Go API", format: "latex" as const };
    expect(editorFinish(raw, "plain", "Cut p99 latency 40% on the Go API")).toBe(raw);
    expect(editorFinish(raw, "plain", "Cut p99 latency 45% on the Go API")).toEqual({ body: "Cut p99 latency 45% on the Go API", format: "plain" });
    const plain = { body: "40% up", format: "plain" as const };
    expect(editorFinish(plain, "raw", "40\\% up")).toBe(plain);
    expect(editorFinish(plain, "raw", "\\textbf{40\\%} up")).toEqual({ body: "\\textbf{40\\%} up", format: "latex" });
    expect(editorFinish(null, "plain", "   ")).toBeNull();
    expect(editorFinish(null, "plain", "New one")).toEqual({ body: "New one", format: "plain" });
  });

  it("the editor shows the bank's warnings (unbalanced braces, unescaped %, characters outside ASCII)", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).toMatch(/bulletWarnings\(text, mode === "raw" \? "latex" : "plain"\)/);
  });
});

describe("Save to bank and Use current resume as base (K54, K55, K57)", () => {
  it("#K54 Save to bank appears after an edit, and goes away once the bank holds that text", () => {
    const { bank, swe } = fixture();
    const d = draftFromBase(swe, bank);
    const b = d.entries[1].bullets[0];
    expect(canSaveToBank(b, "acme", bank)).toBe(false);
    const edited = { ...b, body: "Built a queue for 14 teams", format: "plain" as const };
    expect(canSaveToBank(edited, "acme", bank)).toBe(true);
    const saved = { ...bank, bullets: [...bank.bullets, bullet("new", "acme", "Built a queue for 14 teams", ["swe"], "plain")] };
    expect(canSaveToBank(edited, "acme", saved)).toBe(false);
    // Swapping to another bank version isn't an edit to save.
    const swapped = { ...b, body: bank.bullets[0].body, format: "latex" as const, bankId: "a0" };
    expect(canSaveToBank(swapped, "acme", bank)).toBe(false);
  });

  it("#K54 Save to bank goes through save_bullet_to_bank (insert only), and 'exists' says it's already there", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).toMatch(/bankApi\.saveBullet\(target, submitted\.body, submitted\.format, tags, "bank"\)/);
    expect(ui).toMatch(/already in the bank/);
    expect(ui).not.toMatch(/updateBullet|update_resume_bullet/);
  });

  it("#K55 #K57 Use current resume as base points at bank ids; an edit never saved to the bank is left out and listed", () => {
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const talos = bank.entries.find((e) => e.id === "talos")!;
    let next = addEntry(d, talos, bank, "swe");
    next = { ...next, entries: next.entries.map((e, i) => (i === 1 ? { ...e, bullets: [e.bullets[1], { ...e.bullets[0], body: "Never saved", format: "plain" }] } : e)) };
    next = { ...next, skills: [{ ...next.skills[0], body: "Go only" }] };
    const label = (f: { title?: string; org?: string }) => [f.title, f.org].filter(Boolean).join(" · ");
    const { base, selection, leftOut } = baseFromDraft(next, bank, order, label);
    expect(base).toEqual({
      entries: [{ entry_id: "edu", bullet_ids: [] }, { entry_id: "acme", bullet_ids: ["a0"] }, { entry_id: "beta", bullet_ids: ["b0"] }, { entry_id: "talos", bullet_ids: ["t0", "t1"] }],
      skill_lines: [],
    });
    expect(leftOut).toEqual([
      { kind: "bullet", where: "Engineer · Acme", text: "Never saved" },
      { kind: "skill", where: "Languages", text: "Go only" },
    ]);
    // base_text is the plain text of what the base now points at: no unsaved edit, no header.
    const text = baseTextOf(selection, order);
    expect(text).toContain("Cut p99 latency 40% on the Go API");
    expect(text).not.toContain("Never saved");
    expect(text).not.toMatch(/Alex Example|alex@example|555-0100/);
    expect(text.startsWith("EDUCATION")).toBe(true);
  });

  it("#K57 an edit that was saved to the bank (same text) is used by its new bank id", () => {
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const next: Draft = { ...d, entries: d.entries.map((e, i) => (i === 2 ? { ...e, bullets: [{ ...e.bullets[0], body: "Saved edit", format: "plain", bankId: null }] } : e)) };
    const withSaved = { ...bank, bullets: [...bank.bullets, bullet("b9", "beta", "Saved edit", ["swe"], "plain")] };
    const { base, leftOut } = baseFromDraft(next, withSaved, order, () => "");
    expect(leftOut).toEqual([]);
    expect(base.entries[2]).toEqual({ entry_id: "beta", bullet_ids: ["b9"] });
  });

  it("#K57 Use current resume as base writes base_selection and base_text through update_resume_template, and the header never goes in", () => {
    const ui = read("components/resume/UseAsBase.tsx");
    expect(ui).toMatch(/bankApi\.updateTemplate\(p\.template, \{ baseSelection: p\.base, baseText: baseTextOf\(p\.selection, p\.template\.sectionOrder\) \}\)/);
    const lib = read("lib/resumeBuilder.ts");
    const fn = lib.slice(lib.indexOf("export function baseTextOf"), lib.indexOf("// ---- Draft storage"));
    expect(fn).not.toMatch(/header/i);
  });

  it("the bank screen's slot finds the newest builder draft for a template on this device", () => {
    const { bank, swe } = fixture();
    const a = { draft: { ...draftFromBase(swe, bank), updatedAt: "2026-11-02T00:00:00.000Z" }, company: "Ramp" };
    const b = { draft: { ...draftFromBase(swe, bank), updatedAt: "2026-11-05T00:00:00.000Z" }, company: "Acme" };
    const items = new Map<string, string>([
      [draftKey({ kind: "application", id: "app1" }, "tswe"), JSON.stringify(a)],
      [draftKey({ kind: "reminder", id: "rem1" }, "tswe"), JSON.stringify(b)],
      [draftKey({ kind: "application", id: "app2" }, "taiml"), JSON.stringify({ ...b, draft: { ...b.draft, templateId: "taiml", updatedAt: "2027-01-01T00:00:00.000Z" } })],
      ["talos.other", "x"],
    ]);
    const keys = [...items.keys()];
    const store: KeyStore = { length: keys.length, key: (i) => keys[i] ?? null, getItem: (k) => items.get(k) ?? null };
    const got = latestDraft(store, "tswe");
    expect(got?.company).toBe("Acme");
    expect(got?.owner).toEqual({ kind: "reminder", id: "rem1" });
    expect(latestDraft(store, "nope")).toBeNull();
  });
});

describe("Review fixes (slice 3, round 1)", () => {
  it("(1) every draft change is made from the latest draft, so a slow Save to bank can't undo a newer edit", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    // No update writes back a whole draft, entry or bullet captured earlier.
    expect(ui).not.toMatch(/change\(\{/);
    expect(ui).not.toMatch(/update\(\{/);
    expect(ui).toMatch(/setDraft\(\(d\) => \(\{ \.\.\.f\(d\)/);
    // Save to bank marks the bullet only if it still has the text that was saved.
    expect(ui).toMatch(/x\.body === submitted\.body && x\.format === submitted\.format \?/);
  });

  it("(2) the base confirmation closes when the template, the draft or the bank changes, and applies only what it listed", () => {
    const ui = read("components/resume/UseAsBase.tsx");
    expect(ui).toMatch(/generation\.current \+= 1;\n\s+setConfirm\(null\);/);
    expect(ui).toMatch(/\}, \[template\.id, draft\]\);/);
    expect(ui).toMatch(/onClick=\{\(\) => apply\(confirm\)\}/);
    expect(ui).toMatch(/bankApi\.updateTemplate\(p\.template, \{ baseSelection: p\.base/);
  });

  it("(3) a to-apply item's drafts and picked base carry over to its application, never over the application's own", () => {
    const { bank, swe, aiml } = fixture();
    const rem = { kind: "reminder" as const, id: "rem1" };
    const app = { kind: "application" as const, id: "app1" };
    const mine = JSON.stringify({ draft: draftFromBase(aiml, bank), company: "Ramp" });
    const items = new Map<string, string>([
      [draftKey(rem, "tswe"), JSON.stringify({ draft: draftFromBase(swe, bank), company: "Ramp" })],
      [draftKey(rem, "taiml"), JSON.stringify({ draft: draftFromBase(aiml, bank), company: "Ramp (old)" })],
      [draftKey(app, "taiml"), mine],
      [draftKey({ kind: "reminder", id: "other" }, "tswe"), "x"],
      [pickKey(rem), "tswe"],
    ]);
    const store: KeyStoreRW = {
      get length() { return items.size; },
      key: (i) => [...items.keys()][i] ?? null,
      getItem: (k) => items.get(k) ?? null,
      setItem: (k, v) => void items.set(k, v),
    };
    expect(carryDrafts(store, [rem], app)).toBe(1);
    expect(readStoredDraft(items.get(draftKey(app, "tswe")) ?? null, "tswe")?.company).toBe("Ramp");
    expect(items.get(draftKey(app, "taiml"))).toBe(mine);
    expect(items.get(pickKey(app))).toBe("tswe");
    expect(items.has(draftKey(rem, "tswe"))).toBe(true);
    expect(carryDrafts(store, [rem], app)).toBe(0);
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).toMatch(/carryReminderDrafts\(id\)/);
  });

  it("(4) entries show grouped by output section and move only within their section, so every move changes the output", () => {
    const { bank, swe, order } = fixture();
    const talos = bank.entries.find((e) => e.id === "talos")!;
    const d0 = draftFromBase(swe, bank);
    // A project inserted between the two experiences in the draft's own list.
    const withProject = { ...d0, entries: [d0.entries[0], d0.entries[1], addEntry(d0, talos, bank, "aiml").entries.at(-1)!, d0.entries[2]] };
    expect(sectionGroups(withProject, order).map((g) => [g.title, g.indexes])).toEqual([
      ["Education", [0]],
      ["Experience", [1, 3]],
      ["Projects", [2]],
    ]);
    expect(entryNeighbour(withProject.entries, 1, 1)).toBe(3);
    expect(entryNeighbour(withProject.entries, 2, 1)).toBe(-1);
    expect(entryNeighbour(withProject.entries, 2, -1)).toBe(-1);
    const moved = moveEntry(withProject, withProject.entries[1].key, 1);
    expect(moved.entries.map((e) => e.entryId)).toEqual(["edu", "beta", "talos", "acme"]);
    const tex = (d: Draft) => generate({ ...preamble, sectionOrder: order }, toSelection(d, bank, order));
    expect(tex(moved)).not.toBe(tex(withProject));
    expect(moveEntry(withProject, withProject.entries[2].key, 1)).toBe(withProject);
    // Entries whose kind the template has no section for come last, in their own group.
    expect(sectionGroups(withProject, ["Experience"]).map((g) => g.indexes)).toEqual([[1, 3], [0, 2]]);
  });

  it("(5) Save to bank's 'exists' reads the matched row fresh, and offers the bank's spacing instead of switching silently", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    const save = ui.slice(ui.indexOf("function SaveToBank("), ui.indexOf("// ---- Entry and bullet cards"));
    expect(save).toMatch(/const row = res\.id \? await bankBullet\(res\.id\) : null;/);
    // Only an identical row marks the bullet; a different one waits for "Use the bank's version".
    expect(save).toMatch(/if \(row && row\.body === submitted\.body && row\.format === submitted\.format\) \{\n\s+onSaved/);
    expect(save).toMatch(/Use the bank&apos;s version/);
    expect(save).not.toMatch(/bank\.bullets\.find\(\(x\) => x\.id === res\.id\)/);
    expect(read("lib/resumeBuilderData.ts")).toMatch(/from\("resume_bullets"\)[\s\S]*\.eq\("id", id\)\.is\("deleted_at", null\)/);
  });

  it("(6) Mark applied locks the to-apply items before reading their files, and the snapshot save rechecks after its lock", () => {
    const sql = read("supabase/migrations/20261126130000_resume_builder.sql").replace(/--.*$/gm, "");
    const trig = sql.slice(sql.indexOf("create or replace function public.close_apply_reminders()"));
    expect(trig.indexOf("where r.id = any (v_ids) order by r.id for update;")).toBeGreaterThan(-1);
    expect(trig.indexOf("for update;")).toBeLessThan(trig.indexOf("for v_before in"));
    const save = sql.slice(sql.indexOf("create function public.save_resume_snapshot("), sql.indexOf("create or replace function public.close_apply_reminders()"));
    expect(save.indexOf("for share;")).toBeLessThan(save.indexOf("into v_applied;"));
  });
});

describe("Review fixes (slice 3, round 2)", () => {
  it("(7) Start over saves the base as the draft, so a carried to-apply draft can't come back", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    const fn = ui.slice(ui.indexOf("const startOver = () => {"), ui.indexOf("const startFrom = "));
    // 9D-03: the reset draft is put in place (and so stored) through replaceWithUndo, which marks it changed.
    expect(fn).toMatch(/const \{ draft: next, previous \} = resetDraftToBase\(draft, template, bank\);\n\s+if \(isJobOwner\(owner\)\) return replaceWithUndo\(next, previous,/);
    const replace = ui.slice(ui.indexOf("const replaceWithUndo = "), ui.indexOf("const startOver = "));
    expect(replace).toMatch(/dirty\.current = true;\n\s+local\.current = true;\n\s+setDraft\(next\);/);
    expect(ui).not.toMatch(/clearDraft/);
  });

  it("(8) Use current resume as base rebuilds the proposal from a fresh bank read and stops if it changed", () => {
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const label = () => "";
    const shown = baseFromDraft(d, bank, order, label);
    // Another tab removes a bullet the draft uses.
    const fresh = { ...bank, bullets: bank.bullets.filter((x) => x.id !== "a0") };
    expect(sameProposal(baseFromDraft(d, fresh, order, label), shown)).toBe(false);
    expect(sameProposal(baseFromDraft(d, bank, order, label), shown)).toBe(true);
    // Another tab edits a bullet's text in the bank: the draft's copy no longer matches, so it changes too.
    const edited = { ...bank, bullets: bank.bullets.map((x) => (x.id === "b0" ? { ...x, body: "Edited elsewhere" } : x)) };
    expect(sameProposal(baseFromDraft(d, edited, order, label), shown)).toBe(false);
    const ui = read("components/resume/UseAsBase.tsx");
    const apply = ui.slice(ui.indexOf("const apply = async"), ui.indexOf("const counts ="));
    expect(apply.indexOf("await propose()")).toBeGreaterThan(-1);
    expect(apply.indexOf("await propose()")).toBeLessThan(apply.indexOf("bankApi.updateTemplate("));
    expect(apply).toMatch(/if \(!sameProposal\(p, shown\)\)/);
    expect(ui.slice(ui.indexOf("const propose = async"), ui.indexOf("const start = async"))).toMatch(/await loadBank\(\)/);
  });

  it("(9) the clipboard fallback box shows only while it holds what Copy LaTeX would produce now", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).toMatch(/const showFallback = fallback !== null && blockers\.length === 0 && fallback === texNow;/);
    expect(ui).toMatch(/\{showFallback && \(/);
    expect(ui).toMatch(/Changed since the last copy/);
  });
});

describe("Review fixes (slice 3, round 3): Use current resume as base as one rule", () => {
  const ui = read("components/resume/UseAsBase.tsx");
  const propose = ui.slice(ui.indexOf("const propose = async"), ui.indexOf("const start = async"));
  const start = ui.slice(ui.indexOf("const start = async"), ui.indexOf("const apply = async"));
  const apply = ui.slice(ui.indexOf("const apply = async"), ui.indexOf("const counts ="));

  it("(11) a read that started before the template or draft changed is discarded, and a shown proposal for another template or draft writes nothing", () => {
    expect(propose).toMatch(/const mine = generation\.current;\n\s+const fresh = await loadBank\(\);\n\s+if \(mine !== generation\.current\) return null;/);
    expect(start).toMatch(/if \(p === null\) return;/);
    expect(apply).toMatch(/if \(p === null\) return;/);
    expect(apply).toMatch(/if \(shown\.template\.id !== template\.id \|\| shown\.draft !== draft\) return setConfirm\(null\);/);
  });

  it("(12) every proposal is shown before it's written, including one with nothing left out, and a changed one replaces it", () => {
    expect(start).toMatch(/setConfirm\(p\);/);
    expect(start).not.toMatch(/apply\(/);
    expect(apply).toMatch(/if \(!sameProposal\(p, shown\)\) \{\n\s+setBusy\(false\);\n\s+setConfirm\(p\);/);
    expect(ui).toMatch(/: "Update base"\}/);
  });

  it("(13) the proposal uses the template's section order from the fresh read, and a new order counts as a change", () => {
    expect(propose).toMatch(/const t = fresh\.templates\.find\(\(x\) => x\.id === template\.id\);/);
    expect(propose).toMatch(/baseFromDraft\(draft, fresh, t\.sectionOrder, fieldsLabel\)/);
    const { bank, swe, order } = fixture();
    const d = draftFromBase(swe, bank);
    const a = baseFromDraft(d, bank, order, () => "");
    const b = baseFromDraft(d, bank, ["Education", "Projects", "Experience", "Technical Skills"], () => "");
    expect(sameProposal(a, b)).toBe(false);
    expect(baseTextOf(b.selection, b.selection.sectionOrder!).indexOf("PROJECTS")).toBe(-1);
  });

  it("(14) a blocked draft can generate the same bytes as an earlier copy, which is why the fallback also needs zero blockers", () => {
    const { bank, swe } = fixture();
    const noProjects = ["Education", "Experience", "Technical Skills"];
    const d = draftFromBase(swe, bank);
    const withProject = addEntry(d, bank.entries.find((e) => e.id === "talos")!, bank, "aiml");
    const tex = (x: Draft) => generate({ ...preamble, sectionOrder: noProjects }, toSelection(x, bank, noProjects));
    expect(tex(withProject)).toBe(tex(d));
    expect(copyLatexBlockers(toSelection(withProject, bank, noProjects), noProjects).length).toBeGreaterThan(0);
  });
});

describe("Review fixes (slice 3, round 4)", () => {
  it("(15) the Base section's newest-draft slot reads the draft again when another tab saves it, so Start from it takes the current draft", () => {
    const ui = read("components/resume/UseAsBase.tsx");
    const slot = ui.slice(ui.indexOf("export function LatestTailorDraft"));
    expect(slot).toMatch(/window\.addEventListener\("storage", read\);/);
    expect(slot).toMatch(/window\.removeEventListener\("storage", read\);/);
  });

  it("(16) an entry whose section the template lacks is left out of the base and listed, so a base never blocks Copy LaTeX", () => {
    const { bank, swe } = fixture();
    const noProjects = ["Education", "Experience", "Technical Skills"];
    const d = addEntry(draftFromBase(swe, bank), bank.entries.find((e) => e.id === "talos")!, bank, "aiml");
    const { base, selection, leftOut } = baseFromDraft(d, bank, noProjects, (f) => f.title ?? "");
    expect(base.entries.map((e) => e.entry_id)).toEqual(["edu", "acme", "beta"]);
    expect(leftOut).toEqual([{ kind: "section", where: "No projects section", text: "Talos" }]);
    expect(copyLatexBlockers(selection, noProjects)).toEqual([]);
  });

  it("(17) a template with no preamble (seeded, not imported yet) turns Copy LaTeX off and says why", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    expect(ui).toMatch(/const unconfigured = !template\.preambleTex\.trim\(\);/);
    expect(ui).toMatch(/disabled=\{copying \|\| blockers\.length > 0 \|\| unconfigured\}/);
    expect(ui).toMatch(/if \(blockers\.length \|\| unconfigured\) return;/);
    expect(ui).toMatch(/has no preamble yet, so Copy LaTeX is off/);
  });

  it("(18) the confirmation shows the base's plain text, so a changed proposal shows what changed", () => {
    const ui = read("components/resume/UseAsBase.tsx");
    expect(ui).toMatch(/\{baseTextOf\(confirm\.selection, confirm\.template\.sectionOrder\)\}/);
  });
});

describe("Review fixes (slice 3, round 5)", () => {
  it("(19) the same builder in another tab: its newer autosave becomes this tab's draft before the next edit", () => {
    const ui = read("components/resume/ResumeBuilder.tsx");
    const fx = ui.slice(ui.indexOf("const onStorage = (e: StorageEvent) => {"), ui.indexOf("// Autosave on this device after each change."));
    expect(fx).toMatch(/if \(e\.key !== key \|\| e\.newValue === null\) return;/);
    expect(fx).toMatch(/setDraft\(\(mine\) => \(theirs\.draft\.updatedAt > mine\.updatedAt \? theirs\.draft : mine\)\);/);
    expect(fx).toMatch(/window\.addEventListener\("storage", onStorage\);/);
  });

  it("(20) a base that would block Copy LaTeX can't be set, and says what to fix", () => {
    const { bank, swe, order } = fixture();
    const broken = { ...bank, bullets: bank.bullets.map((x) => (x.id === "a0" ? { ...x, body: "\\textbf{unclosed" } : x)) };
    const d = draftFromBase(swe, broken);
    const { selection } = baseFromDraft(d, broken, order, () => "");
    expect(copyLatexBlockers(selection, order).length).toBeGreaterThan(0);
    const ui = read("components/resume/UseAsBase.tsx");
    expect(ui).toMatch(/blockers: copyLatexBlockers\(p\.selection, t\.sectionOrder\)/);
    expect(ui).toMatch(/disabled=\{busy \|\| confirm\.blockers\.length > 0\}/);
    const apply = ui.slice(ui.indexOf("const apply = async"), ui.indexOf("const counts ="));
    expect(apply.indexOf("if (p.blockers.length)")).toBeLessThan(apply.indexOf("bankApi.updateTemplate("));
  });

  it("(21) entries left out for a missing section get their own remedy, not Save to bank", () => {
    const ui = read("components/resume/UseAsBase.tsx");
    expect(ui).toMatch(/items=\{confirm\.leftOut\.filter\(\(x\) => x\.kind !== "section"\)\}/);
    expect(ui).toMatch(/items=\{confirm\.leftOut\.filter\(\(x\) => x\.kind === "section"\)\}/);
    expect(ui).toMatch(/add the section to the template in the bank/);
  });
});

describe("Slice 3 wiring, privacy and security (D67, X59-X64)", () => {
  const migration = read("supabase/migrations/20261126130000_resume_builder.sql");
  const sql = migration.replace(/--.*$/gm, "");

  it("#D67 Tailor resume appears on applications and to-apply items, and the builder runs on both", () => {
    // Both kinds of job page show it, folded into Resume tools (9B).
    expect(read("components/resume/JobPage.tsx")).toContain("<ResumeToolsSection job={data} />");
    const tools = read("components/resume/ResumeToolsSection.tsx");
    expect(tools).toMatch(/Tailor resume/);
    expect(tools).toMatch(/href=\{tailorHref\(job\)\}/);
    expect(read("app/tabs/applications/[id]/resume/page.tsx")).toMatch(/<ResumeBuilder kind="application"/);
    expect(read("app/tabs/applications/to-apply/[id]/resume/page.tsx")).toMatch(/<ResumeBuilder kind="reminder"/);
  });

  it("View .tex shows a saved snapshot's source as plain text (a read-only text box) with Copy", () => {
    const files = read("components/resume/ResumeFiles.tsx");
    expect(files).toMatch(/View \.tex/);
    const view = read("components/resume/TexView.tsx");
    expect(view).toMatch(/<textarea[^>]*readOnly value=\{tex\}/);
    expect(view).toMatch(/navigator\.clipboard\?\.writeText/);
  });

  it("save_resume_snapshot checks the hash, dedupes by parent and hash, and logs an actions row", () => {
    expect(sql).toMatch(/create function public\.save_resume_snapshot\(\s*p_application_id uuid, p_reminder_id uuid, p_template_id uuid, p_selection jsonb, p_tex text, p_tex_hash text,\s*p_tool text default 'manual'\)/);
    expect(sql).toContain("p_tex_hash <> encode(pg_catalog.sha256(convert_to(p_tex, 'UTF8')), 'hex')");
    expect(sql).toMatch(/'status', 'exists'/);
    expect(sql).toMatch(/insert into public\.actions/);
    expect(sql).toContain("create unique index application_resumes_dedupe_reminder on public.application_resumes (reminder_id, tex_hash)");
  });

  it("#X59 #X60 execute is revoked from public and anon, then granted to authenticated; no definer, no DELETE", () => {
    const revoke = sql.indexOf("revoke execute on function public.save_resume_snapshot(uuid, uuid, uuid, jsonb, text, text, text) from public, anon;");
    const grant = sql.indexOf("grant execute on function public.save_resume_snapshot(uuid, uuid, uuid, jsonb, text, text, text) to authenticated;");
    expect(revoke).toBeGreaterThan(-1);
    expect(grant).toBeGreaterThan(revoke);
    expect(sql).not.toMatch(/security definer/i);
    expect(sql).not.toMatch(/grant[^;]*\bdelete\b/i);
    expect(sql).not.toMatch(/grant[^;]*\bto\s+anon\b/i);
  });

  it("#X62 builder code logs nothing and never renders HTML", () => {
    for (const f of ["components/resume/ResumeBuilder.tsx", "components/resume/UseAsBase.tsx", "components/resume/TexView.tsx", "lib/resumeBuilder.ts", "lib/resumeBuilderData.ts"]) {
      expect(read(f), f).not.toMatch(/console\.(log|error|warn|info)/);
      expect(read(f), f).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
    }
    expect(sql).not.toMatch(/raise (notice|warning|exception)[^;]*p_(tex|selection)/i);
  });

  it("#X61 #X63 #X64 no model call, chat tool, review packet or weekly email touches snapshots", () => {
    for (const f of ["components/resume/ResumeBuilder.tsx", "lib/resumeBuilder.ts", "lib/resumeBuilderData.ts"]) {
      expect(read(f), f).not.toMatch(/anthropic|openai|\/api\/chat|fetch\(/i);
    }
    const agent = ["lib/reviewPacket.ts"];
    for (const f of agent) expect(read(f), f).not.toMatch(/save_resume_snapshot|resumeBuilder/);
  });
});
