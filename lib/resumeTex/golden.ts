// Golden check: regenerate a file from its own base selection and compare with the source.

import { generate, generateSections, selectionFromParsed } from "./generate";
import { resolveSelection, type BankTemplate, type MergeResult } from "./merge";
import { parse } from "./parse";
import { stripComments } from "./scan";
import type { ParsedTemplate, Selection, TemplateTex } from "./types";

/**
 * The spec's normalization: trailing spaces removed, comment-only lines dropped, runs of blank
 * lines collapsed to one, and leading/trailing blank lines dropped.
 */
export function normalizeForGolden(tex: string): string {
  const out: string[] = [];
  for (const raw of tex.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (line.trimStart().startsWith("%")) continue;
    if (line === "" && (out.length === 0 || out[out.length - 1] === "")) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

/**
 * A looser, layout-insensitive form of what LaTeX reads: normalizeForGolden, then every `%`
 * comment removed (so text a comment hides can't hide a difference, and a brace moved onto a
 * comment line shows as missing), then every run of whitespace (line breaks and indentation
 * included) becomes one space, and spaces just inside braces are dropped. Two files equal here
 * differ only in layout. This is what lets a bullet whose closing brace is on the next line,
 * or an indented heading, still match.
 */
export function layoutForGolden(tex: string): string {
  return stripComments(normalizeForGolden(tex)).replace(/\s+/g, " ").replace(/\{ /g, "{").replace(/ \}/g, "}").trim();
}

export interface GoldenResult {
  /** True when the regenerated file matches the source after normalization. */
  ok: boolean;
  /**
   * "exact": equal under normalizeForGolden (the spec's rule).
   * "layout": equal only under layoutForGolden (indentation or line breaks differ).
   * "none": content differs; see diff.
   */
  match: "exact" | "layout" | "none";
  /** For "none": about 60 characters around the first difference in the layout form of each. */
  diff?: { offset: number; source: string; generated: string };
  /** What was regenerated (the whole file, or the sections only for a fragment without \begin{document}). */
  generated: string;
}

/**
 * Compare `sourceTex` with generate(template, selection). For a fragment (no `\begin{document}`)
 * only the sections are compared, and a line-initial `section{` in the source is read as
 * `\section{` for the comparison (parse() already flags it).
 */
export function compareGolden(sourceTex: string, template: TemplateTex & { hasDocument?: boolean }, selection: Selection): GoldenResult {
  let source = sourceTex;
  let generated: string;
  if (template.hasDocument === false) {
    source = source.replace(/^([ \t]*)section(\*?[ \t]*\{)/gm, "$1\\section$2");
    const end = source.indexOf("\\end{document}");
    if (end >= 0) source = source.slice(0, end);
    generated = generateSections(template.sectionOrder, selection);
  } else {
    generated = generate(template, selection);
  }
  if (normalizeForGolden(source) === normalizeForGolden(generated)) return { ok: true, match: "exact", generated };
  const a = layoutForGolden(source);
  const b = layoutForGolden(generated);
  if (a === b) return { ok: true, match: "layout", generated };
  let k = 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k++;
  const from = Math.max(0, k - 30);
  return { ok: false, match: "none", diff: { offset: k, source: a.slice(from, k + 30), generated: b.slice(from, k + 30) }, generated };
}

/** parse → generate from the file's own base selection → compare. */
export function goldenCheck(sourceTex: string): GoldenResult & { parsed: ParsedTemplate } {
  const parsed = parse(sourceTex);
  return { ...compareGolden(sourceTex, parsed, selectionFromParsed(parsed)), parsed };
}

/**
 * The import gate: regenerate one merged template from its base selection as resolved against
 * the merged bank (what slice 2 will store), and compare with that template's source file.
 * Unlike goldenCheck, this catches a merge that changed the file's content, such as a project
 * whose link or tech differs between the two files and so kept the first file's.
 */
export function goldenCheckMerged(sourceTex: string, template: BankTemplate, bank: Pick<MergeResult, "entries" | "skillLines">): GoldenResult {
  return compareGolden(sourceTex, template, resolveSelection(bank, template.baseSelection));
}
