// Resume Studio, slice 2: the import's pure half (lib/resumeImport), the bank screen's helpers
// (lib/resumeBank), and static checks on the migration, script and screen. Fixtures are the
// LaTeX core's SYNTHETIC files ("Alex Example"); real resumes never enter the repo.
// Test names carry the spec's numbers (I25-I36, K56, K58, D66, S25, X59-X64) where they map.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  baseSummary,
  bulletCountLine,
  bulletWarnings,
  entryLabel,
  groupBank,
  moveItem,
  readBaseSelection,
  templateChanges,
  toggleTag,
  emptySections,
  type BankBulletRow,
  type BankEntryRow,
} from "@/lib/resumeBank";
import { buildPayload, fieldConflicts, firstDifferentLine, formatReport, parseImportArgs, planImport, spacingCollisions } from "@/lib/resumeImport";
import { describeRow } from "@/lib/undo";
import { merge, parse } from "@/lib/resumeTex";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");
const filesUnder = (dir: string): string[] =>
  readdirSync(`${ROOT}${dir}`).flatMap((f) => {
    const p = `${dir}/${f}`;
    return statSync(`${ROOT}${p}`).isDirectory() ? filesUnder(p) : /\.(ts|tsx|mts)$/.test(f) ? [p] : [];
  });

const SWE = read("tests/fixtures/resumeTex/swe.tex");
const AIML = read("tests/fixtures/resumeTex/aiml.tex");
// The SWE file as a second, full file: same entries and bullets, so every check passes.
const SWE2 = SWE;

/** Every piece of resume text a report must never print. */
function secrets(tex: string): string[] {
  const p = parse(tex);
  const out = [
    ...p.headerTex.split("\n"),
    ...p.preambleTex.split("\n"),
    ...p.sections.experience.flatMap((e) => e.bullets.map((b) => b.body)),
    ...p.sections.projects.flatMap((e) => [...e.bullets.map((b) => b.body), e.tech ?? "", e.url ?? ""]),
    ...p.sections.education.map((e) => e.rawTex ?? ""),
    ...p.sections.skills.map((l) => l.body),
  ];
  // Long enough to be content, not a stray brace or a common word.
  return out.map((s) => s.trim()).filter((s) => s.length >= 12);
}

describe("Import plan (I25-I36)", () => {
  const ok = planImport(SWE, SWE2);

  it("#I25 two agreeing files pass every check, with a payload and no problems", () => {
    expect(ok.problems).toEqual([]);
    expect(ok.golden.map((g) => g.result.ok)).toEqual([true, true]);
    expect(ok.payload.templates.map((t) => t.name)).toEqual(["SWE", "AI/ML"]);
  });

  it("#I36 each template's base_selection names payload keys only, in its file's order", () => {
    const keys = new Set(ok.payload.entries.flatMap((e) => [e.key, ...e.bullets.map((b) => b.key)]));
    const lineKeys = new Set(ok.payload.skill_lines.map((l) => l.key));
    for (const t of ok.payload.templates) {
      for (const e of t.base_selection.entries) {
        expect(keys.has(e.entry_key)).toBe(true);
        const entry = ok.payload.entries.find((x) => x.key === e.entry_key)!;
        for (const b of e.bullet_keys) expect(entry.bullets.map((x) => x.key)).toContain(b);
      }
      for (const k of t.base_selection.skill_line_keys) expect(lineKeys.has(k)).toBe(true);
    }
    const m = merge(parse(SWE), parse(SWE2));
    expect(ok.payload.templates[0].base_selection.entries.map((e) => e.entry_key)).toEqual(m.templates[0].baseSelection.entries.map((e) => e.entryKey));
  });

  it("#I27 #I28 tags come from the files: SWE-only entries swe, AI/ML-only aiml, shared bullets both", () => {
    const p = planImport(SWE, AIML).payload;
    const tagsOf = (needle: string) => p.entries.find((e) => e.key.includes(needle))!.tags;
    expect(tagsOf("research assistant")).toEqual(["swe"]);
    expect(tagsOf("study buddy")).toEqual(["aiml"]);
    expect(tagsOf("northwind")).toEqual(["swe", "aiml"]);
    const northwind = p.entries.find((e) => e.key.includes("northwind"))!;
    expect(northwind.bullets.filter((b) => b.tags.length === 2)).toHaveLength(1);
    expect(northwind.bullets.length).toBeGreaterThan(1);
  });

  it("#I35 the Education block goes in verbatim as raw_tex; imported bullets are raw LaTeX as written", () => {
    const edu = ok.payload.entries.find((e) => e.kind === "education")!;
    expect(edu.raw_tex).toBe(parse(SWE).sections.education[0].rawTex);
    const bodies = parse(SWE).sections.experience.flatMap((e) => e.bullets.map((b) => b.body));
    for (const b of bodies) expect(ok.payload.entries.flatMap((e) => e.bullets.map((x) => x.body))).toContain(b);
    expect(ok.payload.entries.flatMap((e) => e.bullets).every((b) => b.format === "latex")).toBe(true);
  });

  it("#P4 base_text has the sections only, never the header's contact details", () => {
    for (const t of ok.payload.templates) {
      expect(t.base_text).not.toMatch(/555-0100|alex@example\.com|github\.com\/alex-example\b(?!\/)/);
      expect(t.base_text).toMatch(/EXPERIENCE/);
    }
  });

  it("a fragment without \\begin{document} borrows the other file's preamble and header, and says so", () => {
    const p = planImport(SWE, AIML);
    const aiml = p.payload.templates[1];
    expect(aiml.preamble_tex).toBe(parse(SWE).preambleTex);
    expect(aiml.header_tex).toBe(parse(SWE).headerTex);
    // The skills opening is the file's own, never borrowed: it sits in the sections.
    expect(aiml.skills_open_tex).toBe(parse(AIML).skillsOpenTex);
    expect(aiml.skills_open_tex).toContain("leftmargin=0in");
    expect(p.payload.templates[0].skills_open_tex).toBe(parse(SWE).skillsOpenTex);
    // A file with no skills opening sends null, so a re-import keeps the one the template has.
    const noSkills = AIML.slice(0, AIML.indexOf("%-----------SKILLS")) + "\\end{document}\n";
    expect(planImport(SWE, noSkills).payload.templates[1].skills_open_tex).toBeNull();
    // A skills section whose opening isn't recognized sends '' (the default the golden check used), not null.
    const odd = AIML.replace("\\small{\\item{", "\\small{ \\item{");
    expect(parse(odd).skillsOpenTex).toBe("");
    expect(planImport(SWE, odd).payload.templates[1].skills_open_tex).toBe("");
    expect(p.notes.join(" ")).toMatch(/AI\/ML: its file has no \\begin\{document\}/);
  });

  it("#I36 the golden gate blocks a file that doesn't regenerate, by line number only", () => {
    const p = planImport(SWE, AIML); // the AI/ML fixture has skipped items, so it can't regenerate
    const g = p.goldenFailures.find((x) => x.template === "AI/ML")!;
    expect(g.match).toBe("none");
    expect(g.sourceLine).toBeGreaterThan(0);
    expect(p.problems.some((x) => /AI\/ML: regenerating the file/.test(x))).toBe(true);
  });

  it("a layout-only match is accepted", () => {
    expect(ok.golden.some((g) => g.result.match === "layout" || g.result.match === "exact")).toBe(true);
    expect(ok.problems).toEqual([]);
  });

  it("the same entry with a different tech line or link in the two files fails the import", () => {
    const other = SWE.replace("$|$ Next.js, PostgreSQL}", "$|$ Next.js, SQLite}");
    expect(fieldConflicts(parse(SWE), parse(other))).toEqual([{ key: expect.stringContaining("habit tracker"), fields: ["tech"] }]);
    const p = planImport(SWE, other);
    expect(p.problems.some((x) => /different tech in the two files/.test(x))).toBe(true);
    const link = SWE.replace("alex-example/tracker", "alex-example/tracker2");
    expect(planImport(SWE, link).conflicts[0].fields).toEqual(["url"]);
  });

  it("#I34 a your-link-here URL is flagged by entry key", () => {
    const p = planImport(SWE, AIML);
    expect(p.placeholderUrls).toEqual([expect.stringContaining("study buddy")]);
  });

  it("#I33 the payload is deterministic: the same files give the same payload", () => {
    expect(planImport(SWE, AIML).payload).toEqual(planImport(SWE, AIML).payload);
  });

  it("firstDifferentLine", () => {
    expect(firstDifferentLine("a\nb\nc", "a\nb\nc")).toBeNull();
    expect(firstDifferentLine("a\nb\nc", "a\nx\nc")).toBe(2);
    expect(firstDifferentLine("a", "a\nb")).toBe(2);
  });

  it("buildPayload keeps a template's preamble (null) when neither file has one", () => {
    const frag = AIML;
    const notes: string[] = [];
    const p = buildPayload(merge(parse(frag), parse(frag)), notes);
    expect(p.templates[0].preamble_tex).toBeNull();
    expect(p.templates[0].header_tex).toBeNull();
    expect(notes).toHaveLength(2);
  });
});

describe("Dry-run report (I25, X62)", () => {
  it("#I25 prints counts by tag, merged duplicates, every warning and skipped item, flagged links and the golden check", () => {
    const text = formatReport(planImport(SWE, AIML)).join("\n");
    expect(text).toMatch(/swe: \d+ entries, \d+ bullets, \d+ skill lines/);
    expect(text).toMatch(/aiml: \d+ entries, \d+ bullets, \d+ skill lines/);
    expect(text).toMatch(/merged across files: \d+ entries, \d+ bullets, \d+ skill lines/);
    expect(text).toMatch(/missing-backslash \(aiml, line 1\)/);
    expect(text).toMatch(/placeholder-url \(aiml, line \d+\)/);
    expect(text).toMatch(/unbalanced-braces \(aiml, line \d+\)/);
    expect(text).toMatch(/unknown-section Publications \(aiml, line \d+\)/);
    expect(text).toMatch(/Links with your-link-here: 1/);
    expect(text).toMatch(/AI\/ML: FAILED \(none\), first difference at normalized line \d+/);
    expect(text).toMatch(/Import blocked/);
  });

  it("#X62 never prints resume text: no header, preamble, bullet, link, tech, skills or skipped excerpt", () => {
    for (const [a, b] of [[SWE, AIML], [SWE, SWE2]]) {
      const plan = planImport(a, b);
      const text = formatReport(plan).join("\n");
      for (const s of [...secrets(a), ...secrets(b)]) expect(text, s).not.toContain(s);
      for (const sk of plan.merged.skipped) if (sk.excerpt && sk.excerpt.trim().length >= 12) expect(text).not.toContain(sk.excerpt.trim());
      for (const w of plan.merged.warnings) expect(text).not.toContain(w.message);
      expect(text).not.toMatch(/555-0100|alex@example\.com/);
    }
  });

  it("a clean pair reports All checks passed", () => {
    expect(formatReport(planImport(SWE, SWE2)).at(-1)).toBe("All checks passed.");
  });
});

describe("Bank screen helpers", () => {
  const e = (id: string, kind: string, created: string, extra: Partial<BankEntryRow> = {}): BankEntryRow => ({
    id, kind, title: null, org: null, tech: null, dates_text: null, url: null, raw_tex: null, tags: [], created_at: created, ...extra,
  });
  const b = (id: string, entry: string, created: string): BankBulletRow => ({ id, entry_id: entry, body: id, format: "plain", tags: [], source: "manual", created_at: created });

  it("groups entries by experience, projects and education, with bullets in bank order", () => {
    const g = groupBank(
      [e("p1", "project", "2"), e("x2", "experience", "3"), e("x1", "experience", "1"), e("ed", "education", "4")],
      [b("b2", "x1", "6"), b("b1", "x1", "5"), b("b3", "p1", "7")],
    );
    expect(g.map((x) => x.kind)).toEqual(["experience", "project", "education", "certification"]);
    expect(g[0].entries.map((x) => x.id)).toEqual(["x1", "x2"]);
    expect(g[0].entries[0].bullets.map((x) => x.id)).toEqual(["b1", "b2"]);
    expect(g[1].entries[0].bullets.map((x) => x.id)).toEqual(["b3"]);
  });

  it("labels entries with their own words", () => {
    expect(entryLabel({ kind: "experience", title: "Engineer", org: "Acme" })).toBe("Engineer · Acme");
    expect(entryLabel({ kind: "project", title: "Talos", org: null })).toBe("Talos");
    expect(entryLabel({ kind: "education", title: null, org: null })).toBe("Education");
  });

  it("toggles tags in the bases' order, keeping a removed base's tag", () => {
    const order = ["swe", "aiml"];
    expect(toggleTag([], "aiml", order)).toEqual(["aiml"]);
    expect(toggleTag(["aiml"], "swe", order)).toEqual(["swe", "aiml"]);
    expect(toggleTag(["swe", "aiml"], "swe", order)).toEqual(["aiml"]);
    expect(toggleTag(["gone", "aiml"], "swe", order)).toEqual(["swe", "aiml", "gone"]);
  });

  it("warns on raw LaTeX problems and on characters outside ASCII", () => {
    expect(bulletWarnings("Cut \\textbf{latency", "latex").map((w) => w.code)).toContain("unbalanced-braces");
    expect(bulletWarnings("40% faster", "latex").map((w) => w.code)).toContain("unescaped-percent");
    expect(bulletWarnings("40% faster", "plain")).toEqual([]);
    expect(bulletWarnings("Café ☃", "plain").map((w) => w.code)).toContain("non-ascii");
  });

  it("moves section titles whole and flags unknown titles", () => {
    // Whole titles move, so one written over two lines ("Work\nHistory") stays one item.
    expect(moveItem(["Education", "Work\nHistory", "Skills"], 1, -1)).toEqual(["Work\nHistory", "Education", "Skills"]);
    expect(moveItem(["a", "b"], 1, 1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(emptySections(["Education", "Publications", "Volunteering", "Certifications"], [{ kind: "custom:volunteering" }])).toEqual(["Publications"]);
  });

  it("reads a stored base selection defensively", () => {
    expect(readBaseSelection(null)).toEqual({ entries: [], skill_lines: [] });
    expect(readBaseSelection({ entries: [{ entry_id: "a", bullet_ids: ["b", 3] }, { x: 1 }], skill_lines: ["s", null] }))
      .toEqual({ entries: [{ entry_id: "a", bullet_ids: ["b"] }], skill_lines: ["s"] });
    expect(baseSummary({ entries: [{ entry_id: "a", bullet_ids: ["b", "c"] }], skill_lines: [] })).toBe("1 entry · 2 bullets · 0 skill lines");
    expect(baseSummary({ entries: [{ entry_id: "a", bullet_ids: [] }, { entry_id: "b", bullet_ids: [] }], skill_lines: ["s"] })).toBe("2 entries · 0 bullets · 1 skill line");
  });

  it("#S25 the count line names bullets", () => {
    expect(bulletCountLine(3, 41, " kafka ")).toBe("3 of 41 bullets mention “kafka”");
    expect(bulletCountLine(1, 1, "go")).toBe("1 of 1 bullet mentions “go”");
  });

  it("an Undo toast names a bank row by kind, never by its text", () => {
    expect(describeRow("resume_bullets", { body: "secret bullet text" })).toBe("bank bullet");
    expect(describeRow("resume_entries", { kind: "project", title: "Secret" })).toBe("bank project entry");
    expect(describeRow("resume_skill_lines", { body: "Go" })).toBe("bank skill line");
  });
});

describe("Slice 2 privacy and security (X59-X64)", () => {
  const migration = read("supabase/migrations/20261126120000_resume_bank.sql");
  const sql = migration.replace(/--.*$/gm, "");
  const BANK = /resume_entries|resume_bullets|resume_skill_lines|header_tex|preamble_tex|base_selection|search_resume_bullets|save_bullet_to_bank|import_resume_bank/;

  it("#X63 the review packet and the weekly email never read the bank", () => {
    for (const f of ["lib/reviewPacket.ts", ...filesUnder("lib/email")]) expect(read(f), f).not.toMatch(BANK);
  });

  it("#X64 no chat tool reads or writes the bank", () => {
    for (const f of filesUnder("lib/agent")) expect(read(f), f).not.toMatch(BANK);
  });

  it("#X62 bank code logs nothing and never renders HTML", () => {
    for (const f of ["components/resume/ResumeBank.tsx", "lib/resumeBank.ts", "lib/resumeBankData.ts", "lib/resumeImport.ts", "app/tabs/applications/resume-bank/page.tsx"]) {
      expect(read(f), f).not.toMatch(/console\.(log|error|warn|info)/);
      expect(read(f), f).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
    }
  });

  it("#X62 the import script prints only the report and counts, and refuses files inside the repo", () => {
    const script = read("scripts/import-resume.mts");
    // Every console call prints a fixed string, the report, a counts line, or the function's own error.
    for (const m of script.matchAll(/console\.(log|error)\(([^;]*)\);/g)) {
      expect(m[2], m[0]).not.toMatch(/payload|plan\.(merged|parsed)|readOutside|readFileSync|\.body|headerTex|preambleTex/);
    }
    expect(script).toMatch(/keep the \.tex files outside the repo/);
    expect(script).toMatch(/database error \$\{error\.code/);
  });

  it("#X59 #X60 the bank tables are owner-only, shed default privileges, and have no DELETE grant", () => {
    for (const t of ["resume_entries", "resume_bullets", "resume_skill_lines"]) {
      expect(migration).toContain(`alter table public.${t} enable row level security;`);
      expect(migration).toMatch(new RegExp(`create policy owner_all on public\\.${t} for all to authenticated\\s+using \\(\\(select public\\.is_owner\\(\\)\\)\\)`));
    }
    const revoke = migration.indexOf("revoke all on public.resume_entries, public.resume_bullets, public.resume_skill_lines from anon, authenticated;");
    expect(revoke).toBeGreaterThan(-1);
    expect(revoke).toBeLessThan(migration.indexOf("grant select, insert, update on public.resume_entries, public.resume_bullets, public.resume_skill_lines to authenticated;"));
    expect(sql).not.toMatch(/grant[^;]*\bdelete\b/i);
    expect(sql).not.toMatch(/grant[^;]*\bto\s+anon\b/i);
    expect(sql).not.toMatch(/security definer/i);
    expect(sql).toMatch(/revoke execute on function[\s\S]*from public, anon;/);
  });

  it("the skills-opening migration keeps the same guards on what it redefines", () => {
    const next = read("supabase/migrations/20261130100000_resume_skills_open.sql");
    const code = next.replace(/--.*$/gm, "");
    expect(code).not.toMatch(/security definer/i);
    expect(code).not.toMatch(/grant[^;]*\bto\s+anon\b/i);
    // Older template actions get the key after the column exists, so their Undo isn't a conflict.
    expect(code.indexOf("update public.actions")).toBeGreaterThan(code.indexOf("add column skills_open_tex text not null default ''"));
    // The old signatures go before the new ones are made, and the new ones get execute rights back.
    for (const [drop, sig] of [
      ["drop function public.resume_template_problem(text, text, text, text[], jsonb, text);", "public.resume_template_problem(text, text, text, text[], jsonb, text, text)"],
      ["drop function public.update_resume_template(uuid, text, text, text, text[], jsonb, text, text);", "public.update_resume_template(uuid, text, text, text, text[], jsonb, text, text, text)"],
    ]) {
      expect(code.indexOf(drop), drop).toBeGreaterThan(-1);
      expect(code.indexOf(drop)).toBeLessThan(code.indexOf(`create function ${sig.split("(")[0]}(`));
      expect(code).toMatch(new RegExp(`revoke execute on function[^;]*${sig.replace(/[()[\]]/g, "\\$&")}[^;]*from public, anon;`));
      expect(code).toMatch(new RegExp(`grant execute on function[^;]*${sig.replace(/[()[\]]/g, "\\$&")}[^;]*to authenticated;`));
    }
    for (const w of ["update_resume_template", "add_resume_template", "import_resume_bank"]) {
      const at = code.search(new RegExp(`create (or replace )?function public\\.${w}\\(`));
      expect(at, w).toBeGreaterThan(-1);
      expect(code.slice(at).split(/\n\$\$;\n/)[0], w).toMatch(/insert into public\.actions/);
    }
  });

  it("every write function logs an actions row", () => {
    const fns = [...sql.matchAll(/create function public\.(\w+)\(/g)].map((m) => m[1]);
    const writers = ["add_resume_entry", "update_resume_entry", "delete_resume_entry", "save_bullet_to_bank", "update_resume_bullet", "delete_resume_bullet",
      "add_skill_line", "update_skill_line", "delete_skill_line", "update_resume_template", "add_resume_template", "import_resume_bank"];
    for (const w of writers) {
      expect(fns).toContain(w);
      const body = sql.slice(sql.indexOf(`create function public.${w}(`)).split(/\n\$\$;\n/)[0];
      expect(body, w).toMatch(/insert into public\.actions/);
    }
  });

  it("the bank search uses the same markers as job description search and strips them from the text first", () => {
    expect(sql).toContain("v_s text := chr(57344);");
    expect(sql).toContain("v_e text := chr(57345);");
    expect(sql).toContain("translate(b.body, v_s || v_e, '')");
    expect(sql).toContain("using gin (to_tsvector('english', translate(body, '<>', '  '))) where deleted_at is null;");
    expect(sql).toContain("to_tsvector('english', translate(b.body, '<>', '  ')) @@ v_tsq");
  });

  it("older template actions get the new columns, so their Undo isn't a conflict", () => {
    expect(migration).toMatch(/update public\.actions[\s\S]*where table_name = 'resume_templates'/);
    expect(migration.indexOf("update public.actions")).toBeGreaterThan(migration.indexOf("alter table public.resume_templates"));
  });

  it("the backup includes the bank tables", () => {
    const backup = read("lib/backupTables.ts");
    for (const t of ["resume_entries", "resume_bullets", "resume_skill_lines", "resume_templates"]) expect(backup).toContain(`"${t}"`);
  });

  it("the old bank route (a static segment beside /tabs/applications/[id]) redirects to the Bullet Bank, and Settings links there", () => {
    expect(read("app/tabs/applications/resume-bank/page.tsx")).toContain('redirect(resumeHref("bank"))');
    expect(read("app/settings/resumes/page.tsx")).toContain('href={resumeHref("bank")}');
    expect(read("components/resume/ResumeTab.tsx")).toContain('<ResumeBank part="bank" />');
  });

  it("#K56 the bank screen adds bullets through Save to bank (insert only), never a direct table write", () => {
    const data = read("lib/resumeBankData.ts");
    expect(data).not.toMatch(/\.from\("resume_(entries|bullets|skill_lines|templates)"\)\.(insert|update|upsert|delete)/);
    expect(data).toContain('rpc("save_bullet_to_bank"');
  });
});

describe("Undo list (slice 2)", () => {
  it("the latest undoable_table includes the bank tables", () => {
    const dir = `${ROOT}supabase/migrations/`;
    const latest = readdirSync(dir).sort().flatMap((f) => {
      const m = readFileSync(`${dir}${f}`, "utf8").match(/function public\.undoable_table\(p_table text\)[\s\S]*?array\[([\s\S]*?)\]\)/);
      return m ? [[...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1])] : [];
    }).at(-1)!;
    for (const t of ["resume_entries", "resume_bullets", "resume_skill_lines", "resume_templates", "application_resumes"]) expect(latest).toContain(t);
  });
});

describe("Review fixes (slice 2)", () => {
  it("the script's arguments are strict: a typo such as --dryrun or --dry-run=true never reaches the write", () => {
    expect(parseImportArgs(["--swe", "a.tex", "--aiml", "b.tex", "--dry-run"])).toEqual({ swe: "a.tex", aiml: "b.tex", dryRun: true });
    expect(parseImportArgs(["--aiml", "b.tex", "--swe", "a.tex"])).toEqual({ swe: "a.tex", aiml: "b.tex", dryRun: false });
    for (const bad of [
      ["--swe", "a.tex", "--aiml", "b.tex", "--dryrun"],
      ["--swe", "a.tex", "--aiml", "b.tex", "--dry-run=true"],
      ["--swe", "a.tex", "--aiml", "b.tex", "extra.tex"],
      ["--swe", "a.tex", "--aiml"],
      ["--swe", "--aiml", "b.tex"],
      ["--swe", "a.tex", "--swe", "c.tex", "--aiml", "b.tex"],
      ["--swe", "a.tex"],
    ]) expect(parseImportArgs(bad), bad.join(" ")).toHaveProperty("error");
    const script = read("scripts/import-resume.mts");
    expect(script.indexOf("parseImportArgs(process.argv.slice(2))")).toBeLessThan(script.indexOf("readOutside(swePath"));
  });

  it("the script refuses files in any worktree of this repo (same git common dir)", () => {
    expect(read("scripts/import-resume.mts")).toMatch(/"rev-parse", "--path-format=absolute", "--git-common-dir"/);
  });

  it("bullets under one entry that differ only in spacing block the import (they may render differently)", () => {
    // A % comment ends the line in one and sits mid-line in the other: different LaTeX, same collapsed text.
    const at = SWE.indexOf("\\resumeItemListEnd", SWE.indexOf("\\section{Experience}"));
    const withItem = (item: string) => `${SWE.slice(0, at)}\\resumeItem{${item}}\n${SWE.slice(at)}`;
    const a = withItem("Kept a cache warm %\n  note daily");
    const b = withItem("Kept a cache warm % note daily\n");
    const plan = planImport(a, b);
    expect(spacingCollisions(plan.merged)).toHaveLength(1);
    expect(plan.problems.some((p) => /differ only in spacing or line breaks/.test(p))).toBe(true);
    expect(spacingCollisions(planImport(SWE, SWE2).merged)).toEqual([]);
  });

  it("a template save sends only the fields that editor changed", () => {
    const opened = { name: "SWE", preambleTex: "P", headerTex: "H", skillsOpenTex: "", sectionOrder: ["Education", "Experience"] };
    expect(templateChanges(opened, { ...opened, name: "SWE 2" })).toEqual({ name: "SWE 2" });
    expect(templateChanges(opened, { ...opened })).toEqual({});
    expect(templateChanges(opened, { ...opened, skillsOpenTex: "S" })).toEqual({ skillsOpenTex: "S" });
    expect(templateChanges(opened, { ...opened, headerTex: "H ", sectionOrder: ["Experience", "Education"] }))
      .toEqual({ headerTex: "H ", sectionOrder: ["Experience", "Education"] });
    // Compared with what the form opened with, not the latest props (a reload while it is open).
    expect(read("components/resume/ResumeBank.tsx")).toContain("bankApi.updateTemplate(t, templateChanges(opened, {");
    // Keyed by id: a rename in another tab must not remount an open editor and drop its draft.
    expect(read("components/resume/ResumeBank.tsx")).toContain("<TemplateCard key={t.id} t={t} entries={entries} suggestions={suggestions} />");
  });

  it("the bank reloads after every write, and a failed removal says so", () => {
    expect(read("lib/resumeBankData.ts")).toMatch(/if \(out\.action_id\) dataChanged\(\);/);
    const ui = read("components/resume/ResumeBank.tsx");
    expect(ui).not.toMatch(/onClick=\{\(\) => bankApi\.delete/);
    expect(ui.match(/removing\(bankApi\.delete/g)).toHaveLength(3);
  });
});
