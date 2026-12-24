// 9D-02: user-named bases (keys and labels) and the two new section kinds (certification and
// user-titled custom sections), through the bank, the builder, the LaTeX and the plain text.

import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addSectionTitle } from "@/lib/addSectionTitle";
import { customSectionProblem } from "@/lib/customSectionProblem";
import { emptySections, groupBank, type BankBulletRow, type BankEntryRow } from "@/lib/resumeBank";
import { baseKey } from "@/lib/resumeBaseKey";
import { baseTags } from "@/lib/resumeBaseTags";
import { addEntry, baseFromDraft, draftFromBase, readStoredDraft, sectionGroups, toSelection, type BuilderBank, type BuilderTemplate } from "@/lib/resumeBuilder";
import { tagNames } from "@/lib/resumeTagNames";
import {
  copyLatexBlockers,
  customKind,
  customTitle,
  entrySection,
  generate,
  generateSections,
  isEntryKind,
  resolveSection,
  toPlainText,
  type Selection,
} from "@/lib/resumeTex";

const ROOT = new URL("../../", import.meta.url).pathname;
const T = "2026-12-01T00:00:00Z";

const nurse: Selection = {
  entries: [
    { kind: "experience", title: "Charge Nurse", org: "Mercy Hospital", datesText: "2024 – Present", bullets: [{ body: "Led a 12-bed unit", format: "plain" }] },
    { kind: "certification", title: "BLS", org: "American Heart Association", datesText: "May 2025", bullets: [] },
    { kind: "certification", title: "ACLS", url: "https://example.org/acls", bullets: [] },
    { kind: "custom:Clinical rotations", title: "ICU", org: "St. Mary's", datesText: "Jan 2024 – Mar 2024", bullets: [{ body: "Triage & 50% faster handoffs", format: "plain" }] },
    { kind: "custom:Publications", title: "Fewer falls on night shifts", datesText: "2023", bullets: [] },
  ],
  skillLines: [{ category: "Clinical", body: "IV therapy, triage" }],
};
// Titles as a user types them: spacing and case differ from the entries' own.
const order = ["Experience", "Clinical  Rotations", "Licenses \\& Certifications", "publications", "Skills"];

describe("certification and custom sections in the output", () => {
  it("print in the template's order: certifications on one line, a custom entry with a subtitle on two", () => {
    expect(generateSections(order, nurse)).toMatchInlineSnapshot(`
      "\\section{Experience}
      \\resumeSubHeadingListStart

      \\resumeSubheading
      {Charge Nurse}{\\textbf{2024 -- Present}}
      {Mercy Hospital}{}
      \\resumeItemListStart
      \\resumeItem{Led a 12-bed unit}
      \\resumeItemListEnd

      \\resumeSubHeadingListEnd

      \\section{Clinical  Rotations}
      \\resumeSubHeadingListStart

      \\resumeSubheading
      {ICU}{\\textbf{Jan 2024 -- Mar 2024}}
      {St. Mary's}{}
      \\resumeItemListStart
      \\resumeItem{Triage \\& 50\\% faster handoffs}
      \\resumeItemListEnd

      \\resumeSubHeadingListEnd

      \\section{Licenses \\& Certifications}
      \\resumeSubHeadingListStart

      \\resumeProjectHeading{\\textbf{BLS} $|$ American Heart Association}{\\textbf{May 2025}}

      \\resumeProjectHeading{\\textbf{\\href{https://example.org/acls}{\\underline{ACLS}}}}{}

      \\resumeSubHeadingListEnd

      \\section{publications}
      \\resumeSubHeadingListStart

      \\resumeProjectHeading{\\textbf{Fewer falls on night shifts}}{\\textbf{2023}}

      \\resumeSubHeadingListEnd

      \\section{Skills}
      \\begin{itemize}[leftmargin=0.15in, label={}]
      \\small{\\item{
      \\textbf{Clinical:} IV therapy, triage \\\\
      }}
      \\end{itemize}"
    `);
  });

  it("print in the plain text (Copy as prompt), headed by the order's own titles", () => {
    expect(toPlainText({ sectionOrder: order }, nurse)).toMatchInlineSnapshot(`
      "EXPERIENCE
      Charge Nurse | Mercy Hospital | 2024 – Present
      - Led a 12-bed unit

      CLINICAL ROTATIONS
      ICU | St. Mary's | Jan 2024 – Mar 2024
      - Triage & 50% faster handoffs

      LICENSES & CERTIFICATIONS
      BLS | American Heart Association | May 2025

      ACLS

      PUBLICATIONS
      Fewer falls on night shifts | 2023

      SKILLS
      Clinical: IV therapy, triage"
    `);
  });

  it("a custom section prints once however often its title repeats, and nothing when no entry matches", () => {
    const twice = generateSections(["Publications", "PUBLICATIONS", "Volunteering"], nurse);
    expect(twice.match(/\\section/g)).toHaveLength(1);
    expect(twice).not.toContain("Volunteering");
  });

  it("a whole .tex with a new section still has the header, and the header never reaches the plain text", () => {
    const tex = generate({ preambleTex: "\\documentclass{article}", headerTex: "Alex · alex@example.com", sectionOrder: order }, nurse);
    expect(tex).toContain("\\section{Licenses \\& Certifications}");
    expect(toPlainText({ sectionOrder: order }, nurse)).not.toContain("alex@example.com");
  });

  it("Copy LaTeX is blocked for an entry whose section the order lacks, naming the section", () => {
    const msgs = copyLatexBlockers(nurse, ["Experience", "Skills"]).map((b) => b.message);
    expect(msgs).toContain("This resume has no certifications section, so this entry would be left out. Add the section first.");
    expect(msgs).toContain("This resume has no “Clinical rotations” section, so this entry would be left out. Add the section first.");
    expect(copyLatexBlockers(nurse, order)).toEqual([]);
  });

  it("a certification's or custom entry's link is checked like a project's", () => {
    const bad: Selection = { entries: [{ kind: "certification", title: "X", url: "https://x.org/a#b", bullets: [] }], skillLines: [] };
    expect(copyLatexBlockers(bad, ["Certifications"]).length).toBe(1);
  });
});

describe("section titles and kinds", () => {
  it("resolves built-in, certification and custom titles, keyed for matching entries", () => {
    expect(resolveSection("Technical Skills")).toEqual({ kind: "skills", title: "Technical Skills", key: "skills" });
    expect(resolveSection("Licenses and Certifications")?.key).toBe("certifications");
    expect(resolveSection(" Clinical  Rotations ")).toEqual({ kind: "custom", title: " Clinical  Rotations ", key: "custom:clinical rotations" });
    expect(resolveSection("   ")).toBeNull();
    expect(entrySection("custom:Clinical rotations")).toBe("custom:clinical rotations");
    expect(entrySection("project")).toBe("projects");
    expect(entrySection("award")).toBeNull();
  });

  it("builds and reads a custom kind as the database stores it", () => {
    expect(customKind("  Clinical \n rotations ")).toBe("custom:Clinical rotations");
    expect(customTitle("custom:Publications")).toBe("Publications");
    expect(customTitle("project")).toBeNull();
    expect(["experience", "certification", "custom:Publications"].every(isEntryKind)).toBe(true);
    expect(["award", "custom:", "custom: Untidy", `custom:${"x".repeat(101)}`, 3].some(isEntryKind)).toBe(false);
  });

  it("refuses a custom section titled like a built-in one, a blank one and a long one", () => {
    expect(customSectionProblem("Publications")).toBeNull();
    expect(customSectionProblem("Work Experience")).toMatch(/already a section/);
    expect(customSectionProblem("certifications")).toMatch(/already a section/);
    expect(customSectionProblem("  ")).toMatch(/title/);
    expect(customSectionProblem("x".repeat(101))).toMatch(/100/);
  });

  it("adds a title to a section order once, at most 12", () => {
    expect(addSectionTitle(["Experience"], "  Clinical   rotations ")).toEqual({ order: ["Experience", "Clinical rotations"] });
    expect(addSectionTitle([], "R&D 100%")).toEqual({ order: ["R\\&D 100\\%"] });
    expect(resolveSection("R\\&D 100\\%")?.key).toBe(entrySection(customKind("R&D 100%")));
    expect(addSectionTitle(["Experience"], "work experience")).toEqual({ problem: "This template already has that section." });
    expect(addSectionTitle(["Publications"], "PUBLICATIONS")).toEqual({ problem: "This template already has that section." });
    expect(addSectionTitle(Array.from({ length: 12 }, (_, i) => `S${i}`), "More")).toEqual({ problem: "A template has at most 12 sections." });
    expect(addSectionTitle([], " ")).toEqual({ problem: "Type a section title." });
  });

  it("lists custom titles with no bank entry yet", () => {
    expect(emptySections(["Experience", "Publications", "Awards"], [{ kind: "custom:Publications" }])).toEqual(["Awards"]);
  });
});

const entry = (id: string, kind: string, title: string | null, org: string | null, at = T): BankEntryRow => ({
  id, kind, title, org, tech: null, dates_text: null, url: null, raw_tex: null, tags: [], created_at: at,
});
const bullet = (id: string, entry_id: string, body: string, tags: string[]): BankBulletRow => ({ id, entry_id, body, format: "plain", tags, source: "manual", created_at: T });

describe("the bank screen's groups", () => {
  it("fixed groups first (Certifications even when empty), then custom sections by first entry, labelled as written", () => {
    const g = groupBank(
      [
        entry("v", "custom:Volunteering", "Shelter", null, "2026-12-03T00:00:00Z"),
        entry("p2", "custom:Publications", "Second paper", null, "2026-12-04T00:00:00Z"),
        entry("p1", "custom:Publications", "First paper", null, "2026-12-02T00:00:00Z"),
        entry("x", "experience", "Nurse", "Mercy"),
      ],
      [],
    );
    expect(g.map((x) => [x.label, x.entries.map((e) => e.id)])).toEqual([
      ["Experience", ["x"]],
      ["Projects", []],
      ["Education", []],
      ["Certifications", []],
      ["Publications", ["p1", "p2"]],
      ["Volunteering", ["v"]],
    ]);
    expect(g[4].kind).toBe("custom:Publications");
  });
});

describe("the builder with new kinds", () => {
  const bank: BuilderBank = {
    entries: [entry("x", "experience", "Nurse", "Mercy"), entry("c", "certification", "BLS", "AHA"), entry("p", "custom:Publications", "Paper", "Journal")],
    bullets: [bullet("b1", "p", "Cited 40 times", ["kclin"]), bullet("b2", "p", "Peer reviewed", [])],
    skillLines: [],
  };
  const tpl: BuilderTemplate = {
    id: "t", name: "Clinical", sectionOrder: ["Experience", "Certifications"],
    baseSelection: { entries: [{ entry_id: "x", bullet_ids: [] }, { entry_id: "c", bullet_ids: [] }, { entry_id: "p", bullet_ids: ["b1"] }], skill_lines: [] },
  };

  it("groups entries by section, and a custom entry with no section in the order last", () => {
    const d = draftFromBase(tpl, bank);
    expect(sectionGroups(d, tpl.sectionOrder).map((g) => [g.title, g.indexes])).toEqual([["Experience", [0]], ["Certifications", [1]], ["Not in this template's sections", [2]]]);
    expect(sectionGroups(d, [...tpl.sectionOrder, "publications"]).map((g) => g.title)).toEqual(["Experience", "Certifications", "publications"]);
  });

  it("Save as base leaves out an entry whose custom section the template lacks, saying which", () => {
    const d = draftFromBase(tpl, bank);
    const p = baseFromDraft(d, bank, tpl.sectionOrder, (f) => f.title ?? "");
    expect(p.leftOut).toEqual([{ kind: "section", where: "No “Publications” section", text: "Paper" }]);
    expect(p.base.entries.map((e) => e.entry_id)).toEqual(["x", "c"]);
  });

  it("adding a custom entry takes the bullets tagged for this base's key, and places it after its own section", () => {
    const d = { ...draftFromBase(tpl, bank), entries: [] };
    const withP = addEntry(addEntry(d, bank.entries[2], bank, "kclin"), bank.entries[0], bank, "kclin");
    expect(withP.entries.map((e) => e.entryId)).toEqual(["p", "x"]);
    expect(withP.entries[0].bullets.map((b) => b.bankId)).toEqual(["b1"]);
    expect(toSelection(withP, bank, tpl.sectionOrder).entries[0].kind).toBe("custom:Publications");
  });

  it("a stored draft keeps certification and custom entries and drops an unknown kind", () => {
    const d = draftFromBase(tpl, bank);
    const raw = JSON.stringify({ company: "", draft: { ...d, entries: [...d.entries, { key: "z", entryId: "z", fields: { kind: "award" }, bullets: [] }] } });
    expect(readStoredDraft(raw, "t")!.draft.entries.map((e) => e.fields.kind)).toEqual(["experience", "certification", "custom:Publications"]);
  });
});

describe("bases: keys and labels", () => {
  it("a base's key: tag_key, else the legacy name rule, else its id", () => {
    expect(baseKey({ id: "1", name: "SWE", tagKey: null })).toBe("swe");
    expect(baseKey({ id: "2", name: "AI/ML", tagKey: null })).toBe("aiml");
    expect(baseKey({ id: "3", name: "ML", tagKey: null })).toBe("aiml");
    expect(baseKey({ id: "4", name: "Clinical", tagKey: null })).toBe("4");
    expect(baseKey({ id: "5", name: "ML", tagKey: "5" })).toBe("5");
    expect(baseKey({ id: "6", name: "Software", tagKey: "swe" })).toBe("swe");
  });

  it("matches the database's resume_template_key rule", () => {
    const sql = readFileSync(`${ROOT}supabase/migrations/20261224100000_resume_bases.sql`, "utf8");
    expect(sql).toContain("case regexp_replace(lower(t.name), '[^a-z]', '', 'g') when 'swe' then 'swe' when 'aiml' then 'aiml' when 'ai' then 'aiml' when 'ml' then 'aiml' end");
    expect(sql).toContain("coalesce(\n    t.tag_key,");
  });

  it("one toggle per live base, labelled by its name; two bases sharing a key share a toggle", () => {
    expect(baseTags([
      { id: "1", name: "SWE", tagKey: null },
      { id: "2", name: "Clinical", tagKey: "2" },
      { id: "3", name: "S.W.E.", tagKey: null },
    ])).toEqual([{ key: "swe", label: "SWE / S.W.E." }, { key: "2", label: "Clinical" }]);
  });

  it("names an item's bases, leaving out a removed base's key", () => {
    const bases = [{ key: "2", label: "Clinical" }, { key: "9", label: "Teaching" }];
    expect(tagNames(["9", "gone", "2"], bases)).toBe("Clinical, Teaching");
    expect(tagNames(["gone"], bases)).toBe("");
  });
});

describe("no profession in the universal resume UI", () => {
  it("no SWE or AI/ML wording in the resume screens, the bank or the builder", () => {
    const files = [
      ...readdirSync(`${ROOT}components/resume`).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts")).map((f) => `components/resume/${f}`),
      "lib/resumeBank.ts", "lib/resumeBankData.ts", "lib/resumeBuilder.ts", "lib/resumeBuilderData.ts", "lib/resumeData.ts",
      "lib/resumeBaseTags.ts", "lib/resumeTagNames.ts", "lib/customSectionProblem.ts", "lib/addSectionTitle.ts",
    ];
    const hits = files.flatMap((f) =>
      readFileSync(`${ROOT}${f}`, "utf8").split("\n").flatMap((line, i) => (/\bSWE\b|AI\/ML|\baiml\b|["']swe["']/.test(line) ? [`${f}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
