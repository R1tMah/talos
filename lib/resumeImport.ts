// The one-time import's pure half: parse the SWE and AI/ML .tex files, merge them, check that
// each template regenerates its own file, and build the payload for import_resume_bank and the
// dry-run report. No database, network or file access here (scripts/import-resume.mts does
// those), and nothing a report prints carries resume text: counts, keys, line numbers, codes.
//
// Relative imports only, so the script can load this file under plain Node.

import {
  entryKey,
  goldenCheckMerged,
  merge,
  normalizeForGolden,
  parse,
  resolveSelection,
  sectionKind,
  selectionFromParsed,
  toPlainText,
  type GoldenResult,
  type MergeResult,
  type ParsedTemplate,
} from "./resumeTex/index";

/** The JSON import_resume_bank takes (see 20261126120000_resume_bank.sql). */
export interface ImportPayload {
  entries: {
    key: string;
    kind: string;
    title: string | null;
    org: string | null;
    tech: string | null;
    dates_text: string | null;
    url: string | null;
    raw_tex: string | null;
    tags: string[];
    bullets: { key: string; body: string; format: string; tags: string[] }[];
  }[];
  skill_lines: { key: string; category: string; body: string; tags: string[] }[];
  templates: {
    name: string;
    /** null keeps what the template has. */
    preamble_tex: string | null;
    header_tex: string | null;
    /** The skills block opening, verbatim; '' means the default; null (no skills section in the file) keeps what the template has. */
    skills_open_tex: string | null;
    section_order: string[];
    base_text: string;
    base_selection: { entries: { entry_key: string; bullet_keys: string[] }[]; skill_line_keys: string[] };
  }[];
}

/** An entry present in both files whose link, tech or block differs: the import refuses it. */
export interface FieldConflict {
  key: string;
  fields: string[];
}

/** Where the regenerated file first differs from the source, by line of the normalized text. */
export interface GoldenFailure {
  template: string;
  match: GoldenResult["match"];
  /** 1-based line in normalizeForGolden(source), or null when the text matches but something else blocks it. */
  sourceLine: number | null;
  generatedLine: number | null;
  /** Codes only: unbalanced braces, an unsafe link, a header holding resume macros. */
  blockers: string[];
}

export interface ImportPlan {
  parsed: { swe: ParsedTemplate; aiml: ParsedTemplate };
  merged: MergeResult;
  golden: { template: string; result: GoldenResult }[];
  conflicts: FieldConflict[];
  goldenFailures: GoldenFailure[];
  /** Entry keys whose link contains your-link-here. */
  placeholderUrls: string[];
  /** Notes that don't stop the import (e.g. a fragment borrowing the other file's preamble). */
  notes: string[];
  /** Empty when the import may run. */
  problems: string[];
  payload: ImportPayload;
}

const PLACEHOLDER = "your-link-here";

/**
 * The script's arguments, strictly: --swe <path> and --aiml <path> once each, and --dry-run.
 * Anything else, a repeat, or a missing value is an error, so a typo never reaches the write.
 */
export function parseImportArgs(argv: string[]): { swe: string; aiml: string; dryRun: boolean } | { error: string } {
  let swe: string | undefined;
  let aiml: string | undefined;
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") {
      if (dryRun) return { error: "--dry-run given twice." };
      dryRun = true;
    } else if (a === "--swe" || a === "--aiml") {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) return { error: `${a} needs a file path.` };
      if ((a === "--swe" ? swe : aiml) !== undefined) return { error: `${a} given twice.` };
      if (a === "--swe") swe = v;
      else aiml = v;
      i++;
    } else {
      return { error: `Unknown argument: ${a.startsWith("-") ? a : "(a path without --swe or --aiml)"}` };
    }
  }
  if (!swe || !aiml) return { error: "Both --swe and --aiml are needed." };
  return { swe, aiml, dryRun };
}

/** Whitespace collapsed, as the database's resume_norm_text. */
const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Bullets under one entry (same format) whose text matches only after collapsing whitespace.
 * The bank keeps one such bullet per entry, and they may render differently, so the import
 * refuses them (the database refuses them too).
 */
export function spacingCollisions(merged: Pick<MergeResult, "entries">): { key: string; bullets: string[] }[] {
  const out: { key: string; bullets: string[] }[] = [];
  for (const e of merged.entries) {
    const seen = new Map<string, string>();
    for (const b of e.bullets) {
      const k = `${b.format}\u0000${collapse(b.body)}`;
      const first = seen.get(k);
      if (first !== undefined) out.push({ key: e.key, bullets: [first, b.key] });
      else seen.set(k, b.key);
    }
  }
  return out;
}

/** Entries in both files with a different url, tech or raw block. merge() keeps the first; we refuse instead. */
export function fieldConflicts(swe: ParsedTemplate, aiml: ParsedTemplate): FieldConflict[] {
  const byKey = (p: ParsedTemplate) => new Map(selectionFromParsed(p).entries.map((e) => [entryKey(e), e]));
  const a = byKey(swe);
  const b = byKey(aiml);
  const out: FieldConflict[] = [];
  for (const [key, e] of a) {
    const f = b.get(key);
    if (!f || e.kind === "education") continue; // differing Education blocks are kept apart by merge()
    const fields = (["url", "tech", "rawTex"] as const).filter((k) => (e[k] ?? "") !== (f[k] ?? ""));
    if (fields.length) out.push({ key, fields: fields.map((k) => (k === "rawTex" ? "raw_tex" : k)) });
  }
  return out;
}

/** The first line (1-based) where two texts differ, or null when they're equal. */
export function firstDifferentLine(a: string, b: string): number | null {
  const x = a.split("\n");
  const y = b.split("\n");
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return i + 1;
  return null;
}

/** Map key-based merge output onto the import payload. Pure. */
export function buildPayload(merged: MergeResult, notes: string[] = []): ImportPayload {
  const withDoc = merged.templates.find((t) => t.hasDocument);
  return {
    entries: merged.entries.map((e) => ({
      key: e.key,
      kind: e.kind,
      title: e.title ?? null,
      org: e.org ?? null,
      tech: e.tech ?? null,
      dates_text: e.datesText ?? null,
      url: e.url ?? null,
      raw_tex: e.rawTex ?? null,
      tags: [...e.tags],
      bullets: e.bullets.map((b) => ({ key: b.key, body: b.body, format: b.format, tags: [...b.tags] })),
    })),
    skill_lines: merged.skillLines.map((l) => ({ key: l.key, category: l.category, body: l.body, tags: [...l.tags] })),
    templates: merged.templates.map((t) => {
      // A pasted fragment has no preamble or header: borrow the other file's, or keep what the
      // template already has (null) when neither file has one.
      let preamble: string | null = t.preambleTex;
      let header: string | null = t.headerTex;
      if (!t.hasDocument) {
        preamble = withDoc ? withDoc.preambleTex : null;
        header = withDoc ? withDoc.headerTex : null;
        notes.push(withDoc
          ? `${t.name}: its file has no \\begin{document}, so it uses ${withDoc.name}'s preamble and header.`
          : `${t.name}: its file has no \\begin{document}; the template keeps the preamble and header it has.`);
      }
      return {
        name: t.name,
        preamble_tex: preamble,
        header_tex: header,
        // The file's own opening ('' = the default, as the golden check generated it). null (keep)
        // only when the file has no skills section, so re-importing it never clears one set in the editor.
        skills_open_tex: t.sectionOrder.some((s) => sectionKind(s) === "skills") ? t.skillsOpenTex : null,
        section_order: [...t.sectionOrder],
        // Never includes the header: toPlainText works on sections only.
        base_text: toPlainText({ sectionOrder: t.sectionOrder }, resolveSelection(merged, t.baseSelection)),
        base_selection: {
          entries: t.baseSelection.entries.map((e) => ({ entry_key: e.entryKey, bullet_keys: [...e.bulletKeys] })),
          skill_line_keys: [...t.baseSelection.skillLineKeys],
        },
      };
    }),
  };
}

/** Everything the script needs, from the two files' text. Pure. */
export function planImport(sweTex: string, aimlTex: string): ImportPlan {
  const swe = parse(sweTex);
  const aiml = parse(aimlTex);
  const merged = merge(swe, aiml);
  const sources: Record<string, string> = { swe: sweTex, aiml: aimlTex };
  const golden = merged.templates.map((t) => ({ template: t.name, result: goldenCheckMerged(sources[t.tag], t, merged) }));
  const conflicts = fieldConflicts(swe, aiml);

  const goldenFailures: GoldenFailure[] = [];
  for (const { template, result } of golden) {
    if (result.ok) continue;
    // Compare what the golden check compared: sections only for a fragment.
    const t = merged.templates.find((x) => x.name === template)!;
    let src = sources[t.tag];
    if (!t.hasDocument) {
      src = src.replace(/^([ \t]*)section(\*?[ \t]*\{)/gm, "$1\\section$2");
      const end = src.indexOf("\\end{document}");
      if (end >= 0) src = src.slice(0, end);
    }
    const line = result.match === "none" ? firstDifferentLine(normalizeForGolden(src), normalizeForGolden(result.generated)) : null;
    goldenFailures.push({
      template,
      match: result.match,
      sourceLine: line,
      generatedLine: line,
      blockers: [
        ...(result.blockers ?? []).map((b) => (b.bulletIndex == null ? `entry ${b.entryIndex + 1}: link` : `entry ${b.entryIndex + 1}, bullet ${b.bulletIndex + 1}`)),
        ...(result.reason ? ["header holds resume macros"] : []),
      ],
    });
  }

  const placeholderUrls = merged.entries.filter((e) => (e.url ?? "").includes(PLACEHOLDER)).map((e) => e.key);
  const notes: string[] = [];
  const payload = buildPayload(merged, notes);

  const problems: string[] = [];
  for (const c of conflicts) {
    problems.push(`Entry ${c.key} has a different ${c.fields.join(", ")} in the two files. Make them match in the source files, then run the import again.`);
  }
  for (const g of goldenFailures) {
    problems.push(g.match === "none"
      ? `${g.template}: regenerating the file from its base doesn't match the source (first difference at normalized line ${g.sourceLine ?? "?"}).`
      : `${g.template}: the regenerated file matches, but Copy LaTeX would be blocked (${g.blockers.join("; ") || "see the template"}).`);
  }
  for (const c of spacingCollisions(merged)) {
    problems.push(`Entry ${c.key} has two bullets (${c.bullets.join(", ")}) that differ only in spacing or line breaks. Make them identical in the source files, then run the import again.`);
  }
  if (merged.entries.length === 0) problems.push("Neither file has any entries; nothing to import.");

  return { parsed: { swe, aiml }, merged, golden, conflicts, goldenFailures, placeholderUrls, notes, problems, payload };
}

/**
 * The dry-run report: counts by tag, merged duplicates, every warning and skipped item (code,
 * file, line, and entry key where there is one), golden results by line, flagged links. Never
 * prints a bullet, header, preamble, excerpt or warning message (those can quote the file).
 */
export function formatReport(plan: ImportPlan): string[] {
  const out: string[] = [];
  const { merged } = plan;
  out.push("Resume import report (no resume text is printed)");
  for (const [tag, n] of Object.entries(merged.stats.perTag)) {
    out.push(`  ${tag}: ${n.entries} entries, ${n.bullets} bullets, ${n.skillLines} skill lines`);
  }
  const bullets = merged.entries.reduce((n, e) => n + e.bullets.length, 0);
  out.push(`  bank: ${merged.entries.length} entries, ${bullets} bullets, ${merged.skillLines.length} skill lines`);
  for (const kind of ["experience", "project", "education"]) {
    out.push(`    ${kind}: ${merged.entries.filter((e) => e.kind === kind).length}`);
  }
  out.push(`  merged across files: ${merged.stats.merged.entries} entries, ${merged.stats.merged.bullets} bullets, ${merged.stats.merged.skillLines} skill lines`);
  for (const e of merged.entries) {
    const shared = e.bullets.filter((b) => b.tags.length > 1).length;
    out.push(`    ${e.key} [${e.tags.join(",")}]: ${e.bullets.length} bullets${shared ? `, ${shared} in both files` : ""}`);
  }

  out.push(`Warnings: ${merged.warnings.length}`);
  for (const w of merged.warnings) out.push(`  ${w.code} (${w.tag ?? "?"}${w.line != null ? `, line ${w.line}` : ""})`);
  out.push(`Skipped (not imported): ${merged.skipped.length}`);
  for (const s of merged.skipped) {
    // name is a macro name or section title, never bullet text; the excerpt is never printed.
    const name = s.name && /^\\?[A-Za-z@*]{1,40}$/.test(s.name) ? ` ${s.name}` : "";
    out.push(`  ${s.reason}${name} (${s.tag ?? "?"}${s.line != null ? `, line ${s.line}` : ""})`);
  }
  out.push(`Links with ${PLACEHOLDER}: ${plan.placeholderUrls.length}`);
  for (const k of plan.placeholderUrls) out.push(`  ${k}`);
  out.push("Golden check:");
  for (const { template, result } of plan.golden) {
    const f = plan.goldenFailures.find((g) => g.template === template);
    out.push(`  ${template}: ${result.ok ? "ok" : "FAILED"} (${result.match})${f?.sourceLine ? `, first difference at normalized line ${f.sourceLine}` : ""}`);
  }
  for (const n of plan.notes) out.push(`Note: ${n}`);
  if (plan.problems.length) {
    out.push(`Import blocked: ${plan.problems.length} problem(s)`);
    for (const p of plan.problems) out.push(`  - ${p}`);
  } else {
    out.push("All checks passed.");
  }
  return out;
}
