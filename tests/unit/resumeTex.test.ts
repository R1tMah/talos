// Resume Studio's LaTeX core (lib/resumeTex). Fixtures are SYNTHETIC ("Alex Example"):
// the user's real .tex files hold contact details and never enter the repo.
// Test names carry the spec's acceptance-test numbers (I26–I36, O37–O44) where they map.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compareGolden,
  copyLatexBlockers,
  datesToTex,
  escapeUrl,
  goldenCheckMerged,
  sectionKind,
  entryKey,
  escapePlain,
  generate,
  goldenCheck,
  latexToPlain,
  latexWarnings,
  layoutForGolden,
  matchText,
  merge,
  mergeTagged,
  nonAsciiWarnings,
  normalizeForGolden,
  parse,
  plainToLatex,
  resolveSelection,
  selectionFromParsed,
  SKILLS_OPEN,
  texHash,
  toPlainText,
  unbalancedBraceIndex,
  type Selection,
} from "@/lib/resumeTex";

const fixture = (name: string) => readFileSync(new URL(`../fixtures/resumeTex/${name}`, import.meta.url), "utf8");
const SWE = fixture("swe.tex");
const AIML = fixture("aiml.tex");
const swe = parse(SWE);
const aiml = parse(AIML);
const allBullets = (p: ReturnType<typeof parse>) => [...p.sections.experience, ...p.sections.projects].flatMap((e) => e.bullets);
const northwind = (p: ReturnType<typeof parse>) => p.sections.experience.find((e) => e.org === "Northwind Logistics")!;

/** A minimal fragment shaped like the fixtures, for one-off cases. */
const frag = (items: string) => `\\section{Experience}
\\resumeSubHeadingListStart
\\resumeSubheading
{Engineer}{\\textbf{Jan. 2025 -- Present}}
{Example Co}{}
\\resumeItemListStart
${items}
\\resumeItemListEnd
\\resumeSubHeadingListEnd
`;

describe("resumeTex: parse", () => {
  it("splits preamble (verbatim, above \\begin{document}), header (up to the first section) and section order", () => {
    expect(swe.hasDocument).toBe(true);
    expect(swe.preambleTex).toBe(SWE.slice(0, SWE.indexOf("\\begin{document}")));
    expect(swe.preambleTex.startsWith("%-------------------------")).toBe(true);
    const afterBegin = SWE.indexOf("\\begin{document}") + "\\begin{document}".length;
    expect(swe.headerTex).toBe(SWE.slice(afterBegin, SWE.indexOf("\\section{Education}")));
    expect(swe.headerTex).toContain("Alex Example");
    expect(swe.sectionOrder).toEqual(["Education", "Experience", "Projects", "Technical Skills"]);
    expect(swe.warnings).toEqual([]);
    expect(swe.skipped).toEqual([]);
  });

  it("reads \\resumeSubheading{role}{\\textbf{dates}}{org}{} as an experience entry, dates stored with an en dash", () => {
    expect(swe.sections.experience.map((e) => [e.title, e.org, e.datesText])).toEqual([
      ["Software Engineer Intern", "Northwind Logistics", "May 2025 \u2013 Aug. 2025"],
      ["Research Assistant", "Example State University Robotics Lab", "Sept. 2024 \u2013 Apr. 2025"],
    ]);
  });

  it("reads \\resumeProjectHeading{\\textbf{\\href{URL}{\\underline{NAME}}} $|$ TECH}{\\textbf{DATE}} as a project", () => {
    expect(swe.sections.projects).toEqual([
      {
        kind: "project",
        title: "Habit Tracker",
        url: "https://github.com/alex-example/tracker",
        tech: "Next.js, PostgreSQL",
        datesText: "Jan. 2025",
        bullets: [{ body: "Shipped a habit tracker with streaks and reminders used by 30 friends", format: "latex" }],
      },
    ]);
  });

  it("reads each \\textbf{Category:} list \\\\ line as a skill line, as plain text", () => {
    expect(swe.sections.skills).toEqual([
      { category: "Languages", body: "Python, TypeScript, C#, SQL" },
      { category: "Frameworks", body: "React, Next.js, FastAPI" },
      { category: "Tools", body: "Git, Docker, AWS" },
    ]);
  });

  it("imports every bullet as format 'latex', body exactly as written", () => {
    expect(northwind(swe).bullets[0]).toEqual({
      body: "Built a \\textbf{TypeScript} service that routed $\\sim$500 daily shipments, cutting manual dispatch by 40\\%",
      format: "latex",
    });
  });

  it("reads a paste with no \\begin{document} from its first section, and flags `section{` with no backslash", () => {
    expect(aiml.hasDocument).toBe(false);
    expect(aiml.preambleTex).toBe("");
    expect(aiml.headerTex).toBe("");
    expect(aiml.sectionOrder).toEqual(["Education", "Experience", "Projects", "Technical Skills"]);
    const codes = aiml.warnings.map((w) => [w.code, w.line]);
    expect(codes).toContainEqual(["no-document", undefined]);
    expect(codes).toContainEqual(["missing-backslash", 1]);
  });

  it("I29: a bullet whose closing brace is on the next line, and one with trailing spaces, import intact", () => {
    const [, trailing, nextLine] = northwind(swe).bullets;
    expect(trailing.body).toBe("Moved the nightly batch job from cron to a queue $\\rightarrow$ failed runs now retry within 5 minutes");
    expect(nextLine.body).toBe("Wrote a parser for config blocks like \\{key: value\\} used by \\textbf{12 \\textbf{internal} teams}");
  });

  it("I30: a bullet with nested \\textbf{} and escaped braces imports with balanced braces", () => {
    const body = northwind(swe).bullets[2].body;
    expect(body).toContain("\\{key: value\\}");
    expect(body).toContain("\\textbf{12 \\textbf{internal} teams}");
    expect(unbalancedBraceIndex(body)).toBe(-1);
    for (const b of allBullets(swe).concat(allBullets(aiml))) expect(unbalancedBraceIndex(b.body)).toBe(-1);
  });

  it("I31: a bullet with unbalanced braces is skipped and reported, and is not repaired", () => {
    const skip = aiml.skipped.find((s) => s.reason === "unbalanced-braces")!;
    expect(skip.line).toBe(20);
    expect(skip.excerpt).toContain("Logged model metrics");
    expect(allBullets(aiml).some((b) => b.body.includes("Logged model metrics"))).toBe(false);
    // The bullets around it still import.
    expect(northwind(aiml).bullets).toHaveLength(2);
    expect(aiml.sections.experience.map((e) => e.title)).toEqual(["Software Engineer Intern", "Machine Learning Intern"]);

    // Too many closing braces: skipped too, never trimmed to fit.
    const extra = parse(frag("\\resumeItem{Good one}\n\\resumeItem{Closed {twice}}}\n\\resumeItem{Another good one}"));
    expect(extra.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Good one", "Another good one"]);
    expect(extra.skipped.map((s) => [s.reason, s.line])).toEqual([["unbalanced-braces", 8]]);
  });

  it("I32: an unknown macro or section is reported and not imported", () => {
    expect(aiml.skipped.map((s) => [s.reason, s.name])).toEqual(
      expect.arrayContaining([
        ["unknown-macro", "vspace"],
        ["unknown-section", "Publications"],
      ]),
    );
    expect(aiml.sectionOrder).not.toContain("Publications");
    const custom = parse(frag("\\resumeItem{Kept}\n\\resumeSubItem{Not a known macro}"));
    expect(custom.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Kept"]);
    expect(custom.skipped).toEqual([expect.objectContaining({ reason: "unknown-macro", name: "resumeSubItem", line: 8 })]);
  });

  it("I34: a URL containing your-link-here is flagged", () => {
    const flagged = aiml.warnings.filter((w) => w.code === "placeholder-url");
    expect(flagged).toEqual([expect.objectContaining({ line: 37 })]);
    expect(flagged[0].message).toContain("https://github.com/your-link-here");
    expect(swe.warnings.some((w) => w.code === "placeholder-url")).toBe(false);
  });

  it("I35: the Education block is stored verbatim as rawTex", () => {
    const start = SWE.indexOf("\\section{Education}") + "\\section{Education}\n".length;
    const end = SWE.indexOf("\\resumeSubHeadingListEnd", start) + "\\resumeSubHeadingListEnd".length;
    expect(swe.sections.education).toEqual([{ kind: "education", rawTex: SWE.slice(start, end), bullets: [] }]);
  });

  it("reports a heading whose braces don't balance, and drops its bullets rather than misfiling them", () => {
    const p = parse("\\section{Experience}\n\\resumeSubHeadingListStart\n\\resumeSubheading\n{Engineer}{\\textbf{2025}\n{Org}{}\n\\resumeItemListStart\n\\resumeItem{Orphan}\n\\resumeItemListEnd\n\\resumeSubHeadingListEnd\n");
    expect(p.sections.experience).toEqual([]);
    expect(p.skipped.map((s) => s.reason)).toEqual(["unbalanced-braces", "item-outside-entry"]);
  });

  it("is deterministic: parsing the same text twice gives equal results", () => {
    expect(parse(SWE)).toEqual(parse(SWE));
    expect(parse(AIML)).toEqual(parse(AIML));
  });
});

describe("resumeTex: merge", () => {
  const m = merge(swe, aiml);
  const nw = m.entries.find((e) => e.org === "Northwind Logistics")!;

  it("I26: a dry run's counts by tag, merged duplicates and every warning come from merge() alone (pure, writes nothing)", () => {
    expect(m.stats.perTag).toEqual({
      swe: { entries: 4, bullets: 6, skillLines: 3 },
      aiml: { entries: 4, bullets: 4, skillLines: 3 },
    });
    expect(m.stats.merged).toEqual({ entries: 2, bullets: 1, skillLines: 1 });
    expect(m.warnings.map((w) => [w.tag, w.code])).toEqual([
      ["aiml", "no-document"],
      ["aiml", "missing-backslash"],
      ["aiml", "placeholder-url"],
    ]);
    expect(m.skipped.map((s) => [s.tag, s.reason])).toEqual([
      ["aiml", "unbalanced-braces"],
      ["aiml", "unknown-macro"],
      ["aiml", "unknown-section"],
    ]);
  });

  it("I27: entries only in one file carry only that file's tag; shared ones carry both", () => {
    const tags = Object.fromEntries(m.entries.map((e) => [e.title ?? e.kind, e.tags]));
    expect(tags).toEqual({
      education: ["swe", "aiml"],
      "Software Engineer Intern": ["swe", "aiml"],
      "Research Assistant": ["swe"],
      "Habit Tracker": ["swe"],
      "Machine Learning Intern": ["aiml"],
      "Study Buddy": ["aiml"],
    });
  });

  it("I28: identical bullets (after collapsing whitespace) merge with both tags; differing versions stay separate under one entry", () => {
    expect(nw.bullets.map((b) => [b.body.slice(0, 20), b.tags])).toEqual([
      ["Built a \\textbf{Type", ["swe", "aiml"]],
      ["Moved the nightly ba", ["swe"]],
      ["Wrote a parser for c", ["swe"]],
      ["Trained a demand-for", ["aiml"]],
    ]);
    // The first file's exact text is kept for a merged bullet.
    expect(nw.bullets[0].body).toBe(northwind(swe).bullets[0].body);
  });

  it("merges skill lines by category the same way", () => {
    expect(m.skillLines.map((l) => [l.key, l.tags])).toEqual([
      [JSON.stringify(["skill", "languages", 0]), ["swe", "aiml"]],
      [JSON.stringify(["skill", "frameworks", 0]), ["swe"]],
      [JSON.stringify(["skill", "tools", 0]), ["swe"]],
      [JSON.stringify(["skill", "ai/ml", 0]), ["aiml"]],
      [JSON.stringify(["skill", "tools", 1]), ["aiml"]],
    ]);
  });

  it("I33: running the import twice creates no duplicates (the same keys and match text find the same rows)", () => {
    const twice = mergeTagged([
      { tag: "swe", name: "SWE", parsed: parse(SWE) },
      { tag: "aiml", name: "AI/ML", parsed: parse(AIML) },
      { tag: "swe", name: "SWE", parsed: parse(SWE) },
      { tag: "aiml", name: "AI/ML", parsed: parse(AIML) },
    ]);
    expect(twice.entries).toEqual(m.entries);
    expect(twice.skillLines).toEqual(m.skillLines);
    expect(entryKey({ kind: "experience", org: " Northwind Logistics", title: "SOFTWARE Engineer Intern", datesText: "May 2025 \u2013 Aug. 2025" })).toBe(nw.key);
    expect(matchText("  a\n   b ")).toBe("a b");
  });

  it("I36: each template's base_selection reproduces its file's entry and bullet order", () => {
    const [t1, t2] = m.templates;
    expect([t1.tag, t1.name, t2.tag, t2.name]).toEqual(["swe", "SWE", "aiml", "AI/ML"]);
    for (const [t, p] of [[t1, swe], [t2, aiml]] as const) {
      const resolved = resolveSelection(m, t.baseSelection);
      const own = selectionFromParsed(p);
      const shape = (s: Selection) => s.entries.map((e) => [e.kind, e.title, e.org, e.bullets.map((b) => matchText(b.body))]);
      expect(shape(resolved)).toEqual(shape(own));
      expect(resolved.skillLines).toEqual(own.skillLines);
      expect(resolved.sectionOrder).toEqual(p.sectionOrder);
    }
    // And the SWE template, regenerated from the merged bank, still matches its source.
    expect(compareGolden(SWE, t1, resolveSelection(m, t1.baseSelection)).ok).toBe(true);
  });

  it("keeps two different Education blocks apart with a title label, since the DB key would collide", () => {
    const edu = (school: string) => parse(`\\section{Education}\n\\resumeSubHeadingListStart\n\\resumeSubheading{${school}}{X}{Y}{Z}\n\\resumeSubHeadingListEnd\n`);
    const r = merge(edu("Example State University"), edu("Example Tech"));
    expect(r.entries.map((e) => [e.key, e.tags])).toEqual([
      [JSON.stringify(["education", "", "", ""]), ["swe"]],
      [JSON.stringify(["education", "", "ai/ml", ""]), ["aiml"]],
    ]);
    expect(r.warnings.map((w) => w.code).filter((c) => c !== "no-document")).toEqual(["education-differs"]);
    const aimlSel = resolveSelection(r, r.templates[1].baseSelection);
    expect(aimlSel.entries[0].rawTex).toContain("Example Tech");
    expect(generate({ preambleTex: "", headerTex: "", sectionOrder: ["Education"] }, aimlSel)).not.toContain("AI/ML");
  });

  it("is deterministic", () => {
    expect(merge(parse(SWE), parse(AIML))).toEqual(m);
  });
});

describe("resumeTex: generate", () => {
  const sel = selectionFromParsed(swe);

  it("O37: regenerating swe.tex from its own base selection matches the source after normalization", () => {
    const g = goldenCheck(SWE);
    expect(g.diff).toBeUndefined();
    expect(g.ok).toBe(true);
    // The fixture is indented like Jake's template, so it matches on layout, not line for line.
    expect(g.match).toBe("layout");
    // The generator's own output round-trips line for line under the spec's normalization.
    const again = goldenCheck(g.generated);
    expect(again.match).toBe("exact");
    expect(again.generated).toBe(g.generated);
  });

  it("O37: a pasted fragment is compared on its sections, and a real difference is reported with context", () => {
    const g = goldenCheck(AIML);
    expect(g.ok).toBe(false);
    expect(g.diff!.source).toContain("Logged model metrics");
    const clean = AIML.replace(/^.*Logged model metrics.*\n/m, "")
      .replace(/^\s*\\vspace\{-4pt\}\n/m, "")
      .replace(/\\section\{Publications\}\n.*\n/, "");
    const ok = goldenCheck(clean);
    expect([ok.ok, ok.match]).toEqual([true, "layout"]);
    expect(ok.generated.startsWith("\\section{Education}")).toBe(true);
  });

  it("assembles preamble, \\begin{document}, header, sections in order, \\end{document}, with exactly the spec's macros", () => {
    const tex = generate(
      { preambleTex: "\\documentclass{article}\n\n", headerTex: "\nHEADER\n", sectionOrder: ["Projects", "Experience", "Technical Skills"] },
      {
        entries: [
          { kind: "experience", title: "Engineer", org: "AT&T", datesText: "Jan. 2025 \u2013 Present", bullets: [{ body: "Plain 50% & more", format: "plain" }, { body: "\\textbf{Raw}", format: "latex" }] },
          { kind: "project", title: "Tool_1", url: "https://x.example/a", tech: "C#", datesText: "2024", bullets: [] },
        ],
        skillLines: [{ category: "AI/ML", body: "PyTorch & JAX" }],
      },
    );
    expect(tex).toBe(
      [
        "\\documentclass{article}",
        "\\begin{document}",
        "HEADER",
        "",
        "\\section{Projects}",
        "\\resumeSubHeadingListStart",
        "",
        "\\resumeProjectHeading{\\textbf{\\href{https://x.example/a}{\\underline{Tool\\_1}}} $|$ C\\#}{\\textbf{2024}}",
        "",
        "\\resumeSubHeadingListEnd",
        "",
        "\\section{Experience}",
        "\\resumeSubHeadingListStart",
        "",
        "\\resumeSubheading",
        "{Engineer}{\\textbf{Jan. 2025 -- Present}}",
        "{AT\\&T}{}",
        "\\resumeItemListStart",
        "\\resumeItem{Plain 50\\% \\& more}",
        "\\resumeItem{\\textbf{Raw}}",
        "\\resumeItemListEnd",
        "",
        "\\resumeSubHeadingListEnd",
        "",
        "\\section{Technical Skills}",
        "\\begin{itemize}[leftmargin=0.15in, label={}]",
        "\\small{\\item{",
        "\\textbf{AI/ML:} PyTorch \\& JAX \\\\",
        "}}",
        "\\end{itemize}",
        "",
        "\\end{document}",
        "",
      ].join("\n"),
    );
  });

  it("writes a project with no link or tech without inventing either", () => {
    const tex = generate({ preambleTex: "", headerTex: "", sectionOrder: ["Projects"] }, { entries: [{ kind: "project", title: "Solo", bullets: [{ body: "x", format: "plain" }] }], skillLines: [] });
    expect(tex).toContain("\\resumeProjectHeading{\\textbf{Solo}}{}\n\\resumeItemListStart\n\\resumeItem{x}\n\\resumeItemListEnd");
    // ...and parse reads it back the same way.
    expect(parse(tex).sections.projects).toEqual([{ kind: "project", title: "Solo", bullets: [{ body: "x", format: "latex" }] }]);
  });

  it("is deterministic, byte for byte", () => {
    expect(generate(swe, selectionFromParsed(parse(SWE)))).toBe(generate(swe, sel));
  });

  it("O40: the same selection produces the same tex_hash, and it is SHA-256 hex", async () => {
    const tex = generate(swe, sel);
    const h = await texHash(tex);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await texHash(generate(swe, selectionFromParsed(parse(SWE))))).toBe(h);
    expect(h).toBe(createHash("sha256").update(tex, "utf8").digest("hex"));
    const changed = structuredClone(sel);
    changed.entries[1].bullets[0].body += ".";
    expect(await texHash(generate(swe, changed))).not.toBe(h);
    expect(await texHash("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("O43: a dash in dates_text is written as --", () => {
    expect(datesToTex("May 2025 \u2013 Aug. 2025")).toBe("May 2025 -- Aug. 2025");
    expect(datesToTex("May 2025 - Present")).toBe("May 2025 -- Present");
    expect(datesToTex("2024-2025")).toBe("2024--2025");
    expect(datesToTex("2024\u20132025")).toBe("2024--2025");
    expect(datesToTex("Fall 2024")).toBe("Fall 2024");
    expect(generate(swe, sel)).toContain("{\\textbf{May 2025 -- Aug. 2025}}");
  });

  it("O44: a raw bullet with unbalanced braces blocks Copy LaTeX, and an unescaped % shows a warning", () => {
    const s: Selection = {
      entries: [
        { kind: "experience", title: "A", bullets: [{ body: "ok \\textbf{x}", format: "latex" }, { body: "bad \\textbf{x", format: "latex" }, { body: "plain {", format: "plain" }] },
        { kind: "project", title: "B", bullets: [{ body: "too many }", format: "latex" }] },
      ],
      skillLines: [],
    };
    expect(copyLatexBlockers(s).map((b) => [b.entryIndex, b.bulletIndex])).toEqual([[0, 1], [1, 0]]);
    expect(copyLatexBlockers(sel)).toEqual([]);
    expect(latexWarnings("bad \\textbf{x").map((w) => w.code)).toEqual(["unbalanced-braces"]);
    expect(latexWarnings("cut by 40% this").map((w) => w.code)).toEqual(["unescaped-percent"]);
    expect(latexWarnings("cut by 40\\% this \\\\ \\{ \\}")).toEqual([]);
    expect(latexWarnings("a \\\\% comment").map((w) => w.code)).toEqual(["unescaped-percent"]);
  });
});

describe("resumeTex: escaping and conversion", () => {
  it("O38: each of the ten special characters produces exactly the listed output", () => {
    const table: [string, string][] = [
      ["%", "\\%"],
      ["&", "\\&"],
      ["#", "\\#"],
      ["_", "\\_"],
      ["$", "\\$"],
      ["{", "\\{"],
      ["}", "\\}"],
      ["^", "\\^{}"],
      ["\\", "\\textbackslash{}"],
      ["~", "$\\sim$"],
      ["\u223C", "$\\sim$"],
      ["->", "$\\rightarrow$"],
      ["\u2192", "$\\rightarrow$"],
    ];
    for (const [input, out] of table) expect(escapePlain(input)).toBe(out);
    expect(escapePlain("50% & #1 a_b $5 {x} 2^3 C:\\dir ~500 in->out \u2192 \u223C9")).toBe(
      "50\\% \\& \\#1 a\\_b \\$5 \\{x\\} 2\\^{}3 C:\\textbackslash{}dir $\\sim$500 in$\\rightarrow$out $\\rightarrow$ $\\sim$9",
    );
    expect(escapePlain("~500")).toBe("$\\sim$500");
  });

  it("passes curly quotes, en and em dashes and the typographic apostrophe through", () => {
    const s = "\u201CIt\u2019s\u201D \u2018q\u2019 2024\u20132025 \u2014 done";
    expect(escapePlain(s)).toBe(s);
    expect(nonAsciiWarnings(s)).toEqual([]);
  });

  it("O42: a character outside the pass-through set gets a warning", () => {
    const w = nonAsciiWarnings("Café na\u00EFve caf\u00E9 \u2192 \u223C \u{1F680}");
    expect(w.map((x) => [x.char, x.codePoint])).toEqual([
      ["\u00E9", "U+00E9"],
      ["\u00EF", "U+00EF"],
      ["\u{1F680}", "U+1F680"],
    ]);
    expect(w[0].index).toBe(3);
    expect(nonAsciiWarnings("plain ascii ~ -> {}")).toEqual([]);
  });

  it("O41: converting plain to raw escapes the text", () => {
    expect(plainToLatex("Saved 40% on AT&T's bill -> $2k")).toBe("Saved 40\\% on AT\\&T's bill $\\rightarrow$ \\$2k");
  });

  it("O41: converting raw to plain is refused when the bullet contains a macro, and works for known escapes", () => {
    const refused = latexToPlain("Built a \\textbf{TypeScript} service");
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toContain("\\textbf");
    expect(latexToPlain("a $x^2$ b").ok).toBe(false);
    expect(latexToPlain("50% off").ok).toBe(false);
    expect(latexToPlain("in->out").ok).toBe(false);
    expect(latexToPlain("a~b").ok).toBe(false);
    expect(latexToPlain("Routed $\\sim$500 at 40\\% \\& C\\# $\\rightarrow$ \\{x\\} 2\\^{}3 \\textbackslash{}")).toEqual({
      ok: true,
      plain: "Routed ~500 at 40% & C# \u2192 {x} 2^3 \\",
    });
  });

  it("O39: every imported bullet that uses only the known escapes round-trips through plain text unchanged", () => {
    let roundTripped = 0;
    for (const b of allBullets(swe).concat(allBullets(aiml))) {
      const r = latexToPlain(b.body);
      if (!r.ok) continue;
      expect(plainToLatex(r.plain)).toBe(b.body);
      roundTripped++;
    }
    expect(roundTripped).toBe(7);
  });
});

describe("resumeTex: plain text for Copy as prompt", () => {
  const text = toPlainText(swe, selectionFromParsed(swe));

  it("undoes the known escapes and strips macros", () => {
    expect(text).toBe(
      [
        "EDUCATION",
        "Example State University | Springfield, USA | Bachelor of Science in Computer Science | Aug. 2022 \u2013 May 2026",
        "",
        "EXPERIENCE",
        "Software Engineer Intern | Northwind Logistics | May 2025 \u2013 Aug. 2025",
        "- Built a TypeScript service that routed ~500 daily shipments, cutting manual dispatch by 40%",
        "- Moved the nightly batch job from cron to a queue \u2192 failed runs now retry within 5 minutes",
        "- Wrote a parser for config blocks like {key: value} used by 12 internal teams",
        "",
        "Research Assistant | Example State University Robotics Lab | Sept. 2024 \u2013 Apr. 2025",
        "- Ran 200+ simulation trials & summarized results for the weekly lab meeting",
        "- Cut sensor_log parsing time from 9 minutes to 40 seconds",
        "",
        "PROJECTS",
        "Habit Tracker | Next.js, PostgreSQL | Jan. 2025",
        "- Shipped a habit tracker with streaks and reminders used by 30 friends",
        "",
        "TECHNICAL SKILLS",
        "Languages: Python, TypeScript, C#, SQL",
        "Frameworks: React, Next.js, FastAPI",
        "Tools: Git, Docker, AWS",
      ].join("\n"),
    );
  });

  it("never includes the header or contact details", () => {
    for (const secret of ["Alex Example", "555-0100", "alex@example.com", "github.com/alex-example\u007D"]) expect(text).not.toContain(secret);
    expect(text).not.toContain("\\");
  });
});

describe("resumeTex: golden normalization", () => {
  it("ignores trailing spaces, repeated blank lines and comment-only lines, and nothing else", () => {
    expect(normalizeForGolden("a  \n\n\n  % note\nb\t\n% x\n\n")).toBe("a\n\nb");
    expect(normalizeForGolden("  a\nb")).not.toBe(normalizeForGolden("a\nb"));
    expect(layoutForGolden("\\resumeItem{text\n    }\n  \\x")).toBe(layoutForGolden("\\resumeItem{text}\n\\x"));
    expect(layoutForGolden("a b")).not.toBe(layoutForGolden("a  c"));
  });

  it("compares what LaTeX reads: a brace moved onto a comment line is a difference, a comment's own text is not", () => {
    expect(layoutForGolden("\\resumeItem{a % note\n}")).not.toBe(layoutForGolden("\\resumeItem{a % note}"));
    expect(layoutForGolden("a % one\nb")).toBe(layoutForGolden("a % two\nb"));
    expect(layoutForGolden("40\\% off")).not.toBe(layoutForGolden("40\\%"));
  });

  it("fails when a bullet's content changes", () => {
    const g = compareGolden(SWE.replace("30 friends", "31 friends"), swe, selectionFromParsed(swe));
    expect([g.ok, g.match]).toEqual([false, "none"]);
    expect(g.diff!.source).toContain("31 friends");
  });
});

describe("resumeTex: review fixes", () => {
  const proj = (url: string, tech: string) =>
    `\\section{Projects}\n\\resumeSubHeadingListStart\n\\resumeProjectHeading{\\textbf{\\href{${url}}{\\underline{Demo}}} $|$ ${tech}}{\\textbf{2025}}\n\\resumeItemListStart\n\\resumeItem{Built it}\n\\resumeItemListEnd\n\\resumeSubHeadingListEnd\n`;

  it("the merged import gate catches a project whose link or tech differs between files", () => {
    const a = proj("https://example.com/src", "Python");
    const b = proj("https://example.com/demo", "Python, Go");
    expect(goldenCheck(b).ok).toBe(true);
    const r = merge(parse(a), parse(b));
    expect(r.warnings.filter((w) => w.code === "entry-fields-differ")).toHaveLength(1);
    expect(goldenCheckMerged(a, r.templates[0], r).ok).toBe(true);
    expect(goldenCheckMerged(b, r.templates[1], r).ok).toBe(false);
    const m = merge(swe, aiml);
    expect(goldenCheckMerged(SWE, m.templates[0], m).ok).toBe(true);
  });

  it("a raw bullet ending in a % comment gets its closing brace on the next line, and reads back intact", () => {
    const sel: Selection = { entries: [{ kind: "experience", title: "E", org: "O", bullets: [{ body: "Cut runtime by 40% roughly", format: "latex" }, { body: "Next", format: "latex" }] }], skillLines: [] };
    const tex = generate({ preambleTex: "", headerTex: "", sectionOrder: ["Experience"] }, sel);
    expect(tex).toContain("\\resumeItem{Cut runtime by 40% roughly\n}\n\\resumeItem{Next}");
    expect(parse(tex).sections.experience[0].bullets.map((b) => b.body)).toEqual(["Cut runtime by 40% roughly", "Next"]);
    expect(copyLatexBlockers(sel)).toEqual([]);
    expect(latexWarnings(sel.entries[0].bullets[0].body).map((w) => w.code)).toEqual(["unescaped-percent"]);
  });

  it("a raw bullet ending in a backslash blocks Copy LaTeX, since it would escape the closing brace", () => {
    const sel: Selection = { entries: [{ kind: "experience", bullets: [{ body: "ends with \\", format: "latex" }, { body: "line break \\\\", format: "latex" }] }], skillLines: [] };
    expect(copyLatexBlockers(sel).map((b) => [b.bulletIndex, b.message])).toEqual([[0, "It ends with a backslash, which would escape the closing brace."]]);
    expect(latexWarnings("ends with \\").map((w) => w.code)).toEqual(["unbalanced-braces"]);
  });

  it("parse recovers at the next macro: two bullets on one line, a \\resumeItem with no argument, an extra } on the next line", () => {
    const one = parse(frag("\\resumeItem{First} \\resumeItem{Second}"));
    expect(one.sections.experience[0].bullets.map((b) => b.body)).toEqual(["First", "Second"]);
    expect(one.skipped).toEqual([]);

    const noArg = parse(frag("\\resumeItem\n\\resumeItem{Next}"));
    expect(noArg.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Next"]);
    expect(noArg.skipped.map((s) => [s.reason, s.line])).toEqual([["unbalanced-braces", 7]]);

    const extra = parse(frag("\\resumeItem{Closed early}\n}\n\\resumeItem{Fine}"));
    expect(extra.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Fine"]);
    expect(extra.skipped.map((s) => [s.reason, s.line])).toEqual([["unbalanced-braces", 7]]);

    const strayThenItem = parse(frag("junk \\resumeItem{Kept}"));
    expect(strayThenItem.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Kept"]);
  });

  it("project links: Entry.url is TeX-ready; escapeUrl makes a typed link safe, and an unsafe one blocks Copy LaTeX", () => {
    expect(escapeUrl("https://example.com/final%20demo#top")).toBe("https://example.com/final\\%20demo\\#top");
    expect(escapeUrl("https://example.com/final\\%20demo")).toBe("https://example.com/final\\%20demo");
    const entry = (url: string): Selection => ({ entries: [{ kind: "project", title: "Demo", url, bullets: [{ body: "x", format: "plain" }] }], skillLines: [] });
    expect(copyLatexBlockers(entry("https://example.com/final%20demo")).map((b) => b.bulletIndex)).toEqual([null]);
    const safe = escapeUrl("https://example.com/final%20demo");
    expect(copyLatexBlockers(entry(safe))).toEqual([]);
    const tex = generate({ preambleTex: "", headerTex: "", sectionOrder: ["Projects"] }, entry(safe));
    expect(parse(tex).sections.projects[0].url).toBe(safe);
  });

  it("keeps the skills block's own opening verbatim, and regenerates with it", () => {
    expect(swe.skillsOpenTex).toBe("\\begin{itemize}[leftmargin=0.15in, label={}]\n\\small{\\item{");
    // aiml.tex's wrapper has leftmargin=0in: the output must write that, not Jake's default.
    expect(aiml.skillsOpenTex).toBe("\\begin{itemize}[leftmargin=0in, label={}]\n\\small{\\item{");
    const sel = selectionFromParsed(aiml);
    const own = generate({ preambleTex: "", headerTex: "", skillsOpenTex: aiml.skillsOpenTex, sectionOrder: aiml.sectionOrder }, sel);
    expect(own).toContain("\\section{Technical Skills}\n\\begin{itemize}[leftmargin=0in, label={}]\n\\small{\\item{\n\\textbf{Languages:}");
    // Blank (or absent) falls back to the default wrapper.
    for (const skillsOpenTex of ["", "  \n", undefined]) {
      expect(generate({ preambleTex: "", headerTex: "", skillsOpenTex, sectionOrder: aiml.sectionOrder }, sel)).toContain(`\\section{Technical Skills}\n${SKILLS_OPEN}\n`);
    }
    // Without the file's own opening the golden check fails on the wrapper.
    const clean = AIML.replace(/^.*Logged model metrics.*\n/m, "").replace(/^\s*\\vspace\{-4pt\}\n/m, "").replace(/\\section\{Publications\}\n.*\n/, "");
    expect(compareGolden(clean, { ...aiml, skillsOpenTex: "" }, sel).match).toBe("none");
    expect(compareGolden(clean, aiml, sel).ok).toBe(true);
  });

  it("keeps comments on the opening lines, so a file with them still regenerates", () => {
    const src = "\\section{Skills}\n \\begin{itemize}[leftmargin=0in, label={}]% wide\n  \\small{\\item{% list\n\\textbf{Tools:} Git \\\\\n}}\n\\end{itemize}\n";
    const g = goldenCheck(src);
    expect(g.parsed.skillsOpenTex).toBe("\\begin{itemize}[leftmargin=0in, label={}]% wide\n\\small{\\item{% list");
    expect([g.ok, g.parsed.skipped]).toEqual([true, []]);
  });

  it("an opening missing one of its two lines isn't kept (the default is written)", () => {
    const p = parse("\\section{Skills}\n\\begin{itemize}[leftmargin=0in]\n\\textbf{Languages:} Go \\\\\n\\end{itemize}\n");
    expect(p.skillsOpenTex).toBe("");
    expect(parse("\\section{Experience}\n").skillsOpenTex).toBe("");
  });

  it("a skills line's \\\\ may sit alone on the next line (after comment-only lines), not after a blank line", () => {
    expect(aiml.sections.skills).toEqual([
      { category: "Languages", body: "Python, TypeScript, C#, SQL" },
      { category: "AI/ML", body: "PyTorch, scikit-learn, Hugging Face" },
      { category: "Tools", body: "Git, Docker, Weights & Biases" },
    ]);
    expect(aiml.warnings.map((w) => w.code)).not.toContain("skill-line-no-linebreak");
    expect(aiml.skipped.filter((s) => s.line && s.line >= 47)).toEqual([]);
    const wrap = (body: string) => `\\section{Skills}\n\\begin{itemize}[leftmargin=0in, label={}]\n\\small{\\item{\n${body}\n}}\n\\end{itemize}\n`;
    const c = parse(wrap("\\textbf{Tools:} Git\n% a note\n   \\\\  % trailing\n\\textbf{Cloud:} AWS \\\\"));
    expect(c.sections.skills).toEqual([{ category: "Tools", body: "Git" }, { category: "Cloud", body: "AWS" }]);
    expect([c.warnings.map((w) => w.code), c.skipped]).toEqual([["no-document"], []]);
    // A blank line is a paragraph break, so that \\ doesn't end the line: warned and skipped as before.
    const b = parse(wrap("\\textbf{Tools:} Git\n\n\\\\"));
    expect(b.sections.skills).toEqual([{ category: "Tools", body: "Git" }]);
    expect(b.warnings.map((w) => w.code)).toContain("skill-line-no-linebreak");
    expect(b.skipped.map((s) => s.reason)).toEqual(["stray-text"]);
    // A line that already ends in \\ doesn't claim the next one.
    expect(parse(wrap("\\textbf{Tools:} Git \\\\\n\\\\")).skipped.map((s) => s.reason)).toEqual(["stray-text"]);
  });

  it("the layout form ignores a space before a \\\\ line break (\\\\ unskips), and nothing else around it", () => {
    expect(layoutForGolden("\\textbf{A:} x\\\\\n\\textbf{B:} y")).toBe(layoutForGolden("\\textbf{A:} x \\\\\n\\textbf{B:} y"));
    // A control space (`\ `) is never dropped; a space between two \\ is, since the second unskips it.
    expect(layoutForGolden("x\\ \\\\")).not.toBe(layoutForGolden("x\\\\"));
    expect(layoutForGolden("{x\\\\ \\\\}")).toBe(layoutForGolden("{x\\\\\\\\}"));
    // A paragraph break before \\ is kept.
    expect(layoutForGolden("{x\n\n\\\\}")).not.toBe(layoutForGolden("{x\\\\}"));
    // After \\ too: spaces go (\\ looks past them for * or [), a paragraph break stays.
    expect(layoutForGolden("{a\\\\ b}")).toBe(layoutForGolden("{a\\\\b}"));
    expect(layoutForGolden("{a\\\\\n\nb}")).not.toBe(layoutForGolden("{a\\\\b}"));
    // So a standalone \\ with a comment glued to it still regenerates: `\\% note` eats the newline.
    const wrap = (body: string) => `\\section{Skills}\n\\begin{itemize}[leftmargin=0in, label={}]\n\\small{\\item{\n${body}\n}}\n\\end{itemize}\n`;
    const g = goldenCheck(wrap("\\textbf{Tools:} Git\n\\\\% note\n\\textbf{Cloud:} AWS \\\\"));
    expect([g.ok, g.parsed.skipped, g.parsed.sections.skills.length]).toEqual([true, [], 2]);
  });

  it("a skills line with a trailing comment imports without it", () => {
    const p = parse("\\section{Skills}\n\\begin{itemize}[leftmargin=0.15in, label={}]\n\\small{\\item{\n\\textbf{Languages:} Python, Go \\\\ % edit next week\n}}\n\\end{itemize}\n");
    expect(p.sections.skills).toEqual([{ category: "Languages", body: "Python, Go" }]);
    expect(p.warnings).toEqual([expect.objectContaining({ code: "no-document" })]);
  });

  it("matchText keeps a line break that ends a comment, so bullets a comment reads differently don't merge", () => {
    expect(matchText("Built a parser % and\nshipped it")).not.toBe(matchText("Built a parser % and shipped\nit"));
    expect(matchText("Built  a\n parser")).toBe(matchText("Built a parser"));
  });

  it("section titles map to a kind by exact alias only", () => {
    expect(["Education", "EXPERIENCE", "Work  Experience", "Projects", "Technical Skills", "Skills"].map(sectionKind)).toEqual([
      "education",
      "experience",
      "experience",
      "projects",
      "skills",
      "skills",
    ]);
    expect(sectionKind("Continuing Education Publications")).toBeNull();
    const p = parse("\\section{Continuing Education Publications}\nx\n\\section{Education}\nreal\n");
    expect(p.sectionOrder).toEqual(["Education"]);
    expect(p.sections.education[0].rawTex).toBe("real");
    expect(p.skipped.map((s) => s.reason)).toEqual(["unknown-section"]);
  });

  it("O43: a hyphen between months or years becomes --, other hyphens stay", () => {
    expect(datesToTex("May-August 2025")).toBe("May--August 2025");
    expect(datesToTex("Jan.-Mar. 2024")).toBe("Jan.--Mar. 2024");
    expect(datesToTex("2024-Present")).toBe("2024--Present");
    expect(datesToTex("Self-paced, 2024")).toBe("Self-paced, 2024");
    expect(datesToTex("May 2025 -- Present")).toBe("May 2025 -- Present");
  });

  it("round 2 (1): the golden form and matchText follow what TeX reads, ignoring only layout", () => {
    // A comment eats its line break: "Type%\nScript" reads "TypeScript".
    expect(layoutForGolden("\\resumeItem{Type%\n  Script}")).not.toBe(layoutForGolden("\\resumeItem{Type Script}"));
    expect(layoutForGolden("\\resumeItem{Type%\n  Script}")).toBe(layoutForGolden("\\resumeItem{TypeScript}"));
    // A paragraph break inside a bullet is not a space.
    expect(layoutForGolden("\\resumeItem{a\n\nb}")).not.toBe(layoutForGolden("\\resumeItem{a b}"));
    expect(matchText("a\n\nb")).not.toBe(matchText("a b"));
    // Layout between macros, and spaces just inside an argument, are ignored.
    expect(layoutForGolden("\\resumeSubheading{a}{b}{c}{}\n\n\n  \\resumeItemListStart")).toBe(layoutForGolden("\\resumeSubheading\n  {a}{b}\n  {c}{}\n\\resumeItemListStart"));
    expect(layoutForGolden("\\resumeItem{  text\n   }")).toBe(layoutForGolden("\\resumeItem{text}"));
    // ...but not spaces deeper in: \textbf{a }b reads differently from \textbf{a}b.
    expect(layoutForGolden("\\resumeItem{\\textbf{a }b}")).not.toBe(layoutForGolden("\\resumeItem{\\textbf{a}b}"));
    // Two variants differing by a paragraph break stay separate bullets, so the merged gate holds.
    const v = (body: string) => frag(`\\resumeItem{${body}}`);
    const r = merge(parse(v("one\n\ntwo")), parse(v("one two")));
    expect(r.entries[0].bullets).toHaveLength(2);
    expect(goldenCheckMerged(v("one two"), r.templates[1], r).ok).toBe(true);
  });

  it("round 2 (3): a backslash inside a trailing comment doesn't block Copy LaTeX", () => {
    const sel: Selection = { entries: [{ kind: "experience", bullets: [{ body: "Saved logs % to C:\\", format: "latex" }] }], skillLines: [] };
    expect(copyLatexBlockers(sel)).toEqual([]);
    const tex = generate({ preambleTex: "", headerTex: "", sectionOrder: ["Experience"] }, sel);
    expect(parse(tex).sections.experience[0].bullets.map((b) => b.body)).toEqual(["Saved logs % to C:\\"]);
  });

  it("round 2 (4): a heading missing an argument doesn't swallow the next heading", () => {
    const p = parse("\\section{Experience}\n\\resumeSubHeadingListStart\n\\resumeSubheading\n{A}{\\textbf{2024}}\n{Org}\n\\resumeSubheading\n{B}{\\textbf{2025}}\n{Org}{}\n\\resumeItemListStart\n\\resumeItem{Kept}\n\\resumeItemListEnd\n\\resumeSubHeadingListEnd\n");
    expect(p.sections.experience.map((e) => [e.title, e.bullets.map((b) => b.body)])).toEqual([["B", ["Kept"]]]);
    expect(p.skipped.map((s) => [s.reason, s.line])).toEqual([["unbalanced-braces", 3]]);
  });

  it("round 2 (6): a heading or skills field that isn't plain text is skipped and reported, never stored raw", () => {
    const p = parse("\\section{Experience}\n\\resumeSubHeadingListStart\n\\resumeSubheading\n{Engineer (\\emph{contract})}{\\textbf{2025}}\n{Org}{}\n\\resumeItemListStart\n\\resumeItem{Orphan}\n\\resumeItemListEnd\n\\resumeSubHeadingListEnd\n\\section{Skills}\n\\textbf{Languages:} \\emph{Python} \\\\\n\\textbf{Tools:} Git \\\\\n");
    expect(p.sections.experience).toEqual([]);
    expect(p.sections.skills).toEqual([{ category: "Tools", body: "Git" }]);
    expect(p.skipped.map((s) => [s.reason, s.line])).toEqual([
      ["field-not-plain", 3],
      ["item-outside-entry", 7],
      ["field-not-plain", 11],
    ]);
  });

  it("round 2 (9): date hyphens match months in any case, and only between endpoints", () => {
    expect(datesToTex("may-aug 2025")).toBe("may--aug 2025");
    expect(datesToTex("2025 - part time")).toBe("2025 - part time");
    expect(datesToTex("Sept. 2024 - June 2025")).toBe("Sept. 2024 -- June 2025");
  });

  it("round 2 (10): an unknown wrapper macro is skipped whole, bullets inside it included", () => {
    const p = parse(frag("\\resumeItem{Real}\n\\draftonly{\n\\resumeItem{Draft one}\n\\resumeItem{Draft two}\n}\n\\resumeItem{Also real}"));
    expect(p.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Real", "Also real"]);
    expect(p.skipped.map((s) => [s.reason, s.name])).toEqual([["unknown-macro", "draftonly"]]);
  });

  it("round 2 (11): a commented \\end{document} doesn't cut a fragment's golden comparison", () => {
    const g = goldenCheck("% Optional footer: \\end{document}\n" + frag("\\resumeItem{One}"));
    expect([g.ok, g.match]).toEqual([true, "layout"]);
  });

  it("round 2 (12): plain text for the prompt never includes what a comment hides", () => {
    const sel: Selection = { entries: [{ kind: "experience", title: "E", bullets: [{ body: "Shipped \\textbf{fast % } draft note\n}", format: "latex" }] }], skillLines: [] };
    const text = toPlainText({ sectionOrder: ["Experience"] }, sel);
    expect(text).toBe("EXPERIENCE\nE\n- Shipped fast");
  });

  it("round 3 (1): text outside braces keeps its word spaces, and a control word keeps its boundary", () => {
    expect(layoutForGolden("\\begin{center}\nAlex Example\n\\end{center}")).not.toBe(layoutForGolden("\\begin{center}\nAlexExample\n\\end{center}"));
    expect(layoutForGolden("\\resumeItem{\\TeX%\nfor docs}")).toBe(layoutForGolden("\\resumeItem{\\TeX for docs}"));
    expect(layoutForGolden("\\resumeItem{\\TeX%\nfor docs}")).not.toBe(layoutForGolden("\\resumeItem{\\TeXfor docs}"));
    expect(matchText("\\TeX%\nfor docs")).not.toBe(matchText("\\TeXfor docs"));
    // Layout between structural macros is still ignored.
    expect(goldenCheck(SWE).ok).toBe(true);
  });

  it("round 3 (12): plain text keeps the word after a control word ended by a comment", () => {
    const sel: Selection = { entries: [{ kind: "experience", title: "E", bullets: [{ body: "Wrote \\LaTeX%\nfor docs", format: "latex" }] }], skillLines: [] };
    expect(toPlainText({ sectionOrder: ["Experience"] }, sel)).toBe("EXPERIENCE\nE\n- Wrote for docs");
  });

  it("round 3 (14): plain skill lines with a literal % match as plain text", () => {
    const sk = (list: string) => parse(`\\section{Skills}\n\\textbf{Languages:} ${list} \\\\\n`);
    const r = merge(sk("Spanish (95\\% reading)"), sk("Spanish (95\\% listening)"));
    expect(r.skillLines.map((l) => [l.body, l.tags])).toEqual([
      ["Spanish (95% reading)", ["swe"]],
      ["Spanish (95% listening)", ["aiml"]],
    ]);
    expect(matchText("95% a", "plain")).not.toBe(matchText("95% b", "plain"));
  });

  it("round 3 (15): a section title is written back as written, lowercase included", () => {
    const src = frag("\\resumeItem{One}").replace("\\section{Experience}", "\\section{experience}");
    const g = goldenCheck(src);
    expect(g.ok).toBe(true);
    expect(g.generated).toContain("\\section{experience}");
  });

  it("round 3 (16): an imported link Copy LaTeX would block is reported and fails the gate", () => {
    const src = proj("https://example.com/demo#overview", "Go");
    const p = parse(src);
    expect(p.warnings.map((w) => w.code)).toContain("url-not-safe");
    const g = goldenCheck(src);
    expect(g.ok).toBe(false);
    expect(g.blockers).toHaveLength(1);
    expect(goldenCheck(proj("https://example.com/demo\\#overview", "Go")).ok).toBe(true);
  });

  it("round 3 (17): a \\section inside an unknown wrapper is not a section boundary", () => {
    const src = frag("\\resumeItem{Real}") + "\\draftonly{\n\\section{Projects}\n\\resumeSubHeadingListStart\n\\resumeProjectHeading{\\textbf{Draft}}{}\n\\resumeSubHeadingListEnd\n}\n";
    const p = parse(src);
    expect(p.sectionOrder).toEqual(["Experience"]);
    expect(p.sections.projects).toEqual([]);
    expect(p.skipped.map((s) => [s.reason, s.name])).toEqual([["unknown-macro", "draftonly"]]);
  });

  it("round 3 (18): raw bullets that differ only in a comment's note stay separate versions", () => {
    const v = (body: string) => frag(`\\resumeItem{${body}}`);
    const r = merge(parse(v("Shipped it % source: Q3 report\n")), parse(v("Shipped it % follow up with Sam\n")));
    expect(r.entries[0].bullets).toHaveLength(2);
    expect(matchText("Shipped  it % note\n")).toBe(matchText("Shipped it % note"));
  });

  it("round 4 (1): a space between text and a macro outside braces is kept", () => {
    expect(layoutForGolden("\\begin{center}\nAlex \\textbf{Example}\n\\end{center}")).not.toBe(layoutForGolden("\\begin{center}\nAlex\\textbf{Example}\n\\end{center}"));
    expect(goldenCheck(SWE).ok).toBe(true);
  });

  it("round 4 (12): a line break \\\\ before a comment continuation isn't read as a control word", () => {
    const sel: Selection = { entries: [{ kind: "experience", title: "E", bullets: [{ body: "Tools \\\\Type%\nScript", format: "latex" }] }], skillLines: [] };
    expect(toPlainText({ sectionOrder: ["Experience"] }, sel)).toBe("EXPERIENCE\nE\n- Tools TypeScript");
  });

  it("round 4 (17): an unbalanced bullet earlier doesn't expose a wrapped draft section", () => {
    const src = frag("\\resumeItem{Broken {brace}\n\\resumeItem{Real}") + "\\draftonly{\n\\section{Projects}\n\\resumeSubHeadingListStart\n\\resumeProjectHeading{\\textbf{Draft}}{}\n\\resumeSubHeadingListEnd\n}\n";
    const p = parse(src);
    expect(p.sectionOrder).toEqual(["Experience"]);
    expect(p.sections.projects).toEqual([]);
    expect(p.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Real"]);
  });

  it("round 4 (19): \\section with its title on the next line is still a section; a header holding entries fails the gate", () => {
    const split = SWE.replace("\\section{Experience}", "\\section\n{Experience}");
    const p = parse(split);
    expect(p.sectionOrder).toEqual(["Education", "Experience", "Projects", "Technical Skills"]);
    expect(p.sections.experience).toHaveLength(2);
    expect(goldenCheck(split).ok).toBe(true);
    // If a section command is ever missed, the entries land in the header: reported, and the gate fails.
    const missed = SWE.replace("\\section{Education}", "\\sectionx{Education}").replace("\\section{Experience}", "\\sectionx{Experience}");
    const m = parse(missed);
    expect(m.warnings.map((w) => w.code)).toContain("header-has-content");
    const g = goldenCheck(missed);
    expect(g.ok).toBe(false);
    expect(g.reason).toContain("header");
  });

  it("round 4 (20): bullets after an unknown heading aren't attached to the previous entry", () => {
    const p = parse(
      "\\section{Experience}\n\\resumeSubHeadingListStart\n\\resumeSubheading\n{Engineer}{\\textbf{2025}}\n{Org}{}\n\\resumeItemListStart\n\\resumeItem{Mine}\n\\resumeItemListEnd\n\\resumeVolunteerHeading{Volunteer Lead}{Library}\n\\resumeItemListStart\n\\resumeItem{Organized reading groups}\n\\resumeItemListEnd\n\\resumeSubHeadingListEnd\n",
    );
    expect(p.sections.experience[0].bullets.map((b) => b.body)).toEqual(["Mine"]);
    expect(p.skipped.map((s) => s.reason)).toEqual(["unknown-macro", "item-outside-entry"]);
  });

  it("R2: a starred \\section* is reported", () => {
    const p = parse(frag("\\resumeItem{One}").replace("\\section{", "\\section*{"));
    expect(p.warnings.map((w) => w.code)).toContain("starred-section");
  });

  it("after round 5 (19): a comment between \\section and its title doesn't hide the section, and a \\section in the header fails the gate", () => {
    const commented = SWE.replace("\\section{Technical Skills}", "\\section% begin skills\n{Technical Skills}");
    const p = parse(commented);
    expect(p.sectionOrder).toEqual(["Education", "Experience", "Projects", "Technical Skills"]);
    expect(p.sections.skills).toHaveLength(3);
    expect(goldenCheck(commented).ok).toBe(true);
    // Any \section the scan can't read as a boundary, left in the header, fails the gate.
    const odd = SWE.replace("\\section{Education}", "\\section\\relax{Education}");
    expect(parse(odd).warnings.map((w) => w.code)).toContain("header-has-content");
    expect(goldenCheck(odd).ok).toBe(false);
  });

  it("after round 5 (1): a space after formatting, before ordinary text, is kept", () => {
    expect(layoutForGolden("\\begin{center}\n\\textbf{Alex} Example\n\\end{center}")).not.toBe(layoutForGolden("\\begin{center}\n\\textbf{Alex}Example\n\\end{center}"));
    expect(goldenCheck(SWE).ok).toBe(true);
  });

  it("after round 5 (21): an entry whose kind has no section blocks Copy LaTeX instead of vanishing", () => {
    const sel: Selection = { sectionOrder: ["Experience"], entries: [{ kind: "project", title: "Course Scheduler", bullets: [] }], skillLines: [] };
    expect(copyLatexBlockers(sel).map((b) => [b.entryIndex, b.bulletIndex])).toEqual([[0, null]]);
    expect(copyLatexBlockers({ ...sel, sectionOrder: undefined }, ["Experience", "Projects"])).toEqual([]);
    expect(copyLatexBlockers({ ...sel, sectionOrder: undefined })).toEqual([]);
  });

  it("after round 5 (22): a section title's escapes are undone in the prompt heading", () => {
    const sel: Selection = { entries: [], skillLines: [{ category: "Tools", body: "Git" }] };
    expect(toPlainText({ sectionOrder: ["Skills \\& Tools"] }, sel)).toBe("SKILLS & TOOLS\nTools: Git");
  });

  it("entry keys can't collide through a | in a field", () => {
    expect(entryKey({ kind: "experience", org: "A|B", title: "C" })).not.toBe(entryKey({ kind: "experience", org: "A", title: "B|C" }));
  });
});
