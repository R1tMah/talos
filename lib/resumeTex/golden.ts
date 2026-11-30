// Golden check: regenerate a file from its own base selection and compare with the source.

import { copyLatexBlockers, generate, generateSections, selectionFromParsed, type CopyBlocker } from "./generate";
import { resolveSelection, type BankTemplate, type MergeResult } from "./merge";
import { HEADER_CONTENT, parse } from "./parse";
import { findUncommented, stripCommentsTeX, texReading } from "./scan";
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
 * A layout-insensitive form of what LaTeX reads: normalizeForGolden, then texReading (comments
 * removed as TeX does, whitespace outside braces dropped, whitespace inside braces reduced to
 * one space or a paragraph break, whitespace just inside an argument's braces trimmed). Two
 * files equal here differ only in layout: indentation, line breaks between macros, and a
 * bullet's closing brace on the next line. A moved paragraph break or comment boundary inside
 * a bullet is a difference.
 * Spaces on either side of a `\\` line break are dropped too: `\\` starts with `\unskip` and
 * looks ahead for `*` or `[` past spaces, so `JUnit\\`, `JUnit \\` and `\\%comment` then the
 * next line all read the same. (A paragraph break on either side is kept.)
 */
export function layoutForGolden(tex: string): string {
  // Escape pairs are matched as tokens, so the `\\` found is a real line break, not the second
  // half of one; a control space (`\ `) is never dropped.
  return texReading(normalizeForGolden(tex)).replace(/(\\\\) +|(\\[\s\S])| +(?=\\\\)/g, (_m, br?: string, esc?: string) => br ?? esc ?? "");
}

export interface GoldenResult {
  /** True when the regenerated file matches the source after normalization and nothing blocks Copy LaTeX. */
  ok: boolean;
  /**
   * "exact": equal under normalizeForGolden (the spec's rule).
   * "layout": equal only under layoutForGolden (indentation or line breaks differ).
   * "none": content differs; see diff.
   */
  match: "exact" | "layout" | "none";
  /** Present when Copy LaTeX would refuse this selection; ok is then false even if the text matches. */
  blockers?: CopyBlocker[];
  /** Present when the template itself can't pass (a header holding resume macros). */
  reason?: string;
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
    const end = findUncommented(source, "\\end{document}", 0);
    if (end >= 0) source = source.slice(0, end);
    generated = generateSections(template.sectionOrder, selection, template.skillsOpenTex);
  } else {
    generated = generate(template, selection);
  }
  // A base that Copy LaTeX would refuse (an unsafe link, an unbalanced raw bullet) never passes.
  const blockers = copyLatexBlockers(selection, template.sectionOrder);
  // Nor does a header holding resume macros: a section command was missed, and the header would echo it.
  const headerProblem = HEADER_CONTENT.test(stripCommentsTeX(template.headerTex)) ? "The header holds \\resume... macros; a section command was probably not recognized." : undefined;
  const pass = blockers.length === 0 && !headerProblem;
  const extra = { ...(blockers.length ? { blockers } : {}), ...(headerProblem ? { reason: headerProblem } : {}) };
  if (normalizeForGolden(source) === normalizeForGolden(generated)) return { ok: pass, match: "exact", generated, ...extra };
  const a = layoutForGolden(source);
  const b = layoutForGolden(generated);
  if (a === b) return { ok: pass, match: "layout", generated, ...extra };
  let k = 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k++;
  const from = Math.max(0, k - 30);
  return { ok: false, match: "none", diff: { offset: k, source: a.slice(from, k + 30), generated: b.slice(from, k + 30) }, generated, ...extra };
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
