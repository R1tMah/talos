// parse(): read one resume .tex (Jake's Resume style) into a ParsedTemplate, by counting braces.
// Deterministic. Never repairs: anything it can't read exactly is skipped and reported.

import { latexToPlain, urlProblem } from "./escape";
import { excerpt, findUncommented, inComment, lineIndex, readGroup, readMacro, skipSpace, stripComments, stripCommentsTeX, unwrap } from "./scan";
import type { Bullet, Entry, ParsedTemplate, ParseWarning, SectionKey, SkillLine, SkippedItem } from "./types";

/** Resume macros that belong in a section, never in the header. */
export const HEADER_CONTENT = /\\(?:resume(?:Item|Subheading|ProjectHeading|SubHeadingListStart|ItemListStart)|section)(?![A-Za-z])/;

/** Section titles the parser knows, lowercased with spaces collapsed. Anything else is unknown. */
export const SECTION_ALIASES: Readonly<Record<SectionKey, readonly string[]>> = {
  education: ["education"],
  experience: ["experience", "work experience", "professional experience", "relevant experience", "employment", "work history"],
  projects: ["projects", "personal projects", "technical projects", "selected projects", "project experience"],
  skills: ["skills", "technical skills", "skills & tools", "skills and tools"],
};

/** Map a section title as written to its kind by exact alias (case and spacing ignored), or null. */
export function sectionKind(title: string): SectionKey | null {
  const t = title.toLowerCase().replace(/\\&/g, "&").replace(/\s+/g, " ").trim();
  for (const key of Object.keys(SECTION_ALIASES) as SectionKey[]) if (SECTION_ALIASES[key].includes(t)) return key;
  return null;
}

/** Thrown by field() when a heading or skills field isn't plain text; its item is skipped and reported. */
class FieldNotPlain extends Error {}

/**
 * Plain-text form of a heading or skills field as written. Fields are stored plain and escaped
 * on output, so one that uses any other macro can't be stored: throws FieldNotPlain.
 */
function field(raw: string, what: string, _line?: number, _warnings?: ParseWarning[]): string {
  const t = raw.trim();
  const r = latexToPlain(t);
  if (r.ok) return r.plain;
  throw new FieldNotPlain(`${what} "${excerpt(t, 60)}" isn't plain text: ${r.reason}`);
}

/** Dates are stored with an en dash where the .tex has `--`. */
function dates(raw: string, line: number, warnings: ParseWarning[]): string {
  return field(raw, "Dates", line, warnings).replace(/--/g, "–");
}

interface SectionSpan {
  title: string;
  /** Index of the `\section` (or bare `section`) that starts it. */
  start: number;
  /** Index just after the title group. */
  bodyStart: number;
  /** Index where its body ends (next section or \end{document}). */
  end: number;
  line: number;
}

/**
 * Parse one resume .tex.
 * - Preamble: everything above `\begin{document}`, verbatim.
 * - Header: everything after `\begin{document}` up to the first section, verbatim.
 * - A file with no `\begin{document}` (a pasted fragment) is read from its first section, with a warning.
 * - A line starting `section{` without the backslash is read as a section, with a warning.
 * - Experience: `\resumeSubheading{role}{\textbf{dates}}{org}{}` then `\resumeItem{...}` bullets.
 * - Projects: `\resumeProjectHeading{\textbf{\href{URL}{\underline{NAME}}} $|$ TECH}{\textbf{DATE}}` then bullets.
 * - Education: one entry whose rawTex is the whole block, verbatim (trailing blank and comment-only lines dropped).
 * - Skills: one SkillLine per `\textbf{Category:} list \\` line; the `\\` may sit alone on the
 *   next line. The itemize wrapper's opening is kept verbatim as skillsOpenTex.
 * - Unbalanced bullets, unknown macros and unknown sections are skipped and reported.
 */
export function parse(tex: string): ParsedTemplate {
  const warnings: ParseWarning[] = [];
  const skipped: SkippedItem[] = [];
  const lineOf = lineIndex(tex);
  const result: ParsedTemplate = {
    hasDocument: false,
    preambleTex: "",
    headerTex: "",
    skillsOpenTex: "",
    sectionOrder: [],
    sections: { experience: [], projects: [], education: [], skills: [] },
    warnings,
    skipped,
  };

  const begin = findUncommented(tex, "\\begin{document}", 0);
  let bodyStart = 0;
  if (begin >= 0) {
    result.hasDocument = true;
    result.preambleTex = tex.slice(0, begin);
    bodyStart = begin + "\\begin{document}".length;
  } else {
    warnings.push({ code: "no-document", message: "No \\begin{document}: this file has no preamble or header, so it is read from its first section." });
  }
  let bodyEnd = findUncommented(tex, "\\end{document}", bodyStart);
  if (bodyEnd < 0) {
    bodyEnd = tex.length;
    if (result.hasDocument) warnings.push({ code: "no-end-document", message: "No \\end{document}: read to the end of the file." });
  }

  flagPlaceholderUrls(tex, lineOf, warnings);

  const spans = findSections(tex, bodyStart, bodyEnd, lineOf, warnings);
  const firstSection = spans.length ? spans[0].start : bodyEnd;
  if (result.hasDocument) {
    result.headerTex = tex.slice(bodyStart, firstSection);
    if (HEADER_CONTENT.test(stripCommentsTeX(result.headerTex))) {
      warnings.push({ code: "header-has-content", message: "The header holds \\resume... macros, so a section command was probably not recognized. The import check fails until it's fixed.", line: lineOf(bodyStart) });
    }
  }
  else if (tex.slice(0, firstSection).trim() !== "") {
    skipped.push({ reason: "stray-text", message: "Text before the first section, with no \\begin{document} to make it a header.", line: 1, excerpt: excerpt(tex.slice(0, firstSection)) });
  }

  const seen = new Set<SectionKey>();
  for (const span of spans) {
    const kind = sectionKind(span.title);
    if (!kind) {
      skipped.push({ reason: "unknown-section", message: `Unknown section "${span.title}" was not imported.`, line: span.line, name: span.title });
      continue;
    }
    if (seen.has(kind)) {
      skipped.push({ reason: "duplicate-section", message: `A second ${kind} section, "${span.title}", was not imported.`, line: span.line, name: span.title });
      continue;
    }
    seen.add(kind);
    result.sectionOrder.push(span.title);
    if (kind === "education") result.sections.education.push(readEducation(tex, span));
    else if (kind === "skills") {
      const s = readSkills(tex, span, lineOf, warnings, skipped);
      result.sections.skills.push(...s.lines);
      result.skillsOpenTex = s.openTex;
    }
    else result.sections[kind].push(...readEntries(tex, span, kind, lineOf, warnings, skipped));
  }
  // Report in file order (stable: file-wide warnings without a line come first).
  warnings.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  skipped.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return result;
}

function flagPlaceholderUrls(tex: string, lineOf: (p: number) => number, warnings: ParseWarning[]) {
  const re = /(?:\\(?:href|url)\{([^}]*)\})|(https?:\/\/[^\s{}]+)/g;
  for (let m = re.exec(tex); m; m = re.exec(tex)) {
    const url = m[1] ?? m[2];
    if (url.includes("your-link-here") && !inComment(tex, m.index)) {
      warnings.push({ code: "placeholder-url", message: `The link ${url} is still a placeholder (your-link-here).`, line: lineOf(m.index) });
    }
  }
}

function findSections(tex: string, from: number, to: number, lineOf: (p: number) => number, warnings: ParseWarning[]): SectionSpan[] {
  const starts: { start: number; brace: number }[] = [];
  // Brace depth (escape- and comment-aware) at each position, so a \section inside an unknown
  // wrapper macro's argument isn't a boundary. A \resumeItem or heading whose argument doesn't
  // balance is stepped over locally (the same rule parse uses to skip it), so it doesn't throw
  // off the depth of everything after it. If depth still doesn't come back to 0 by the end,
  // it can't be trusted, and every \section counts.
  const depthScanner = () => {
    let scanned = from;
    let depth = 0;
    return (pos: number) => {
      while (scanned < pos) {
        const c = tex[scanned];
        if (c === "\\") {
          const { name, end: afterName } = readMacro(tex, scanned);
          if (name === "resumeItem" || name === "resumeSubheading" || name === "resumeProjectHeading") {
            let j = skipSpace(tex, afterName, to);
            while (tex[j] === "{") {
              const g = readGroup(tex, j, to);
              if (!g.ok) {
                j = Math.max(g.end, j + 1);
                break;
              }
              j = g.end;
              if (name === "resumeItem") break;
              j = skipSpace(tex, j, to);
            }
            scanned = j;
            continue;
          }
          scanned = Math.max(afterName, scanned + 2);
        } else if (c === "%") {
          const nl = tex.indexOf("\n", scanned);
          scanned = nl < 0 ? to : nl + 1;
        } else {
          if (c === "{") depth++;
          else if (c === "}") depth = Math.max(0, depth - 1);
          scanned++;
        }
      }
      return depth;
    };
  };
  const trusted = depthScanner()(to) === 0;
  const depthAt = depthScanner();
  const re = /\\section\*?(?:\s|%[^\n]*\n)*\{|^[ \t]*section\*?(?:\s|%[^\n]*\n)*\{/gm;
  re.lastIndex = from;
  for (let m = re.exec(tex); m && m.index < to; m = re.exec(tex)) {
    if (inComment(tex, m.index)) continue;
    if (trusted && depthAt(m.index) > 0) continue;
    const brace = m.index + m[0].length - 1;
    // Judge by the command itself, not by any comment between it and its title.
    const bare = !m[0].trimStart().startsWith("\\");
    const start = bare ? m.index + (m[0].length - m[0].trimStart().length) : m.index;
    if (bare) {
      warnings.push({ code: "missing-backslash", message: "This line starts with section{ and no backslash, which may be a paste cut. It was read as \\section{.", line: lineOf(start) });
    }
    if (/^\s*\\?section\*/.test(m[0])) {
      warnings.push({ code: "starred-section", message: "A starred \\section* is read as a section, but the output writes \\section without the star, so the import check will fail.", line: lineOf(start) });
    }
    starts.push({ start, brace });
  }
  const spans: SectionSpan[] = [];
  starts.forEach((s, k) => {
    const end = k + 1 < starts.length ? starts[k + 1].start : to;
    const g = readGroup(tex, s.brace, end);
    const title = g.ok ? g.inner.trim() : "";
    spans.push({ title, start: s.start, bodyStart: g.ok ? g.end : s.brace + 1, end, line: lineOf(s.start) });
  });
  return spans;
}

function readEducation(tex: string, span: SectionSpan): Entry {
  const lines = tex.slice(span.bodyStart, span.end).split("\n");
  while (lines.length && (lines[lines.length - 1].trim() === "" || lines[lines.length - 1].trim().startsWith("%"))) lines.pop();
  while (lines.length && lines[0].trim() === "") lines.shift();
  return { kind: "education", rawTex: lines.join("\n"), bullets: [] };
}

const SKILLS_WRAPPER = [/^\\begin\{itemize\}(\[.*\])?$/, /^\\small\{\\item\{$/, /^\}\}$/, /^\\end\{itemize\}$/];

/**
 * Index of the line holding a skills line's `\\` when it sits alone on a following line, or -1.
 * Only comment-only lines may come between: a blank line is a paragraph break, so a `\\` after
 * one doesn't end the skills line.
 */
function breakOnLaterLine(lines: string[], k: number): number {
  for (let j = k + 1; j < lines.length; j++) {
    if (lines[j].trim() === "") return -1;
    const t = stripComments(lines[j]).trim();
    if (t === "") continue;
    return t === "\\\\" ? j : -1;
  }
  return -1;
}

function readSkills(
  tex: string,
  span: SectionSpan,
  lineOf: (p: number) => number,
  warnings: ParseWarning[],
  skipped: SkippedItem[],
): { lines: SkillLine[]; openTex: string } {
  const out: SkillLine[] = [];
  // The wrapper's opening lines as written: `\begin{itemize}[...]`, then `\small{\item{`.
  const open: string[] = [];
  const lines = tex.slice(span.bodyStart, span.end).split("\n");
  const starts: number[] = [];
  for (let k = 0, pos = span.bodyStart; k < lines.length; k++) {
    starts.push(pos);
    pos += lines[k].length + 1;
  }
  const consumed = new Set<number>();
  for (let k = 0; k < lines.length; k++) {
    if (consumed.has(k)) continue;
    const line = lineOf(starts[k]);
    const t = stripComments(lines[k]).trim();
    if (t === "") continue;
    if (SKILLS_WRAPPER.some((re) => re.test(t))) {
      // Kept as written, comments too (so `]% note` regenerates); only indentation and trailing
      // spaces go, and a \r of a CRLF file.
      if (open.length === 0 && SKILLS_WRAPPER[0].test(t)) open.push(lines[k].trim());
      else if (open.length === 1 && SKILLS_WRAPPER[1].test(t)) open.push(lines[k].trim());
      continue;
    }
    if (t.startsWith("\\textbf{")) {
      const g = readGroup(t, "\\textbf".length);
      if (g.ok && g.inner.trim().endsWith(":")) {
        let rest = t.slice(g.end);
        const withBreak = /\\\\\s*$/.test(rest);
        const later = withBreak ? -1 : breakOnLaterLine(lines, k);
        if (withBreak) rest = rest.replace(/\\\\\s*$/, "");
        else if (later >= 0) consumed.add(later);
        else warnings.push({ code: "skill-line-no-linebreak", message: "A skills line has no trailing \\\\. The output always writes one.", line });
        try {
          out.push({ category: field(g.inner.trim().slice(0, -1), "Skill category"), body: field(rest, "Skill list") });
        } catch (e) {
          if (!(e instanceof FieldNotPlain)) throw e;
          skipped.push({ reason: "field-not-plain", message: `A skills line was not imported. ${e.message}`, line, excerpt: excerpt(t) });
        }
        continue;
      }
      skipped.push({ reason: "skill-line-shape", message: "A skills line not shaped \\textbf{Category:} list \\\\ was not imported.", line, excerpt: excerpt(t) });
      continue;
    }
    skipped.push({ reason: "stray-text", message: "Text in the skills section that isn't a skills line was not imported.", line, excerpt: excerpt(t) });
  }
  return { lines: out, openTex: open.length === 2 ? open.join("\n") : "" };
}

const LIST_MACROS = new Set(["resumeSubHeadingListStart", "resumeSubHeadingListEnd", "resumeItemListStart", "resumeItemListEnd"]);

function readEntries(
  tex: string,
  span: SectionSpan,
  kind: "experience" | "projects",
  lineOf: (p: number) => number,
  warnings: ParseWarning[],
  skipped: SkippedItem[],
): Entry[] {
  const out: Entry[] = [];
  let current: Entry | null = null;
  const end = span.end;
  let i = span.bodyStart;
  // The bullet read last, while no other token has been read since.
  let lastBullet: { entry: Entry; bullet: Bullet; line: number; start: number } | null = null;

  /** Read n groups after index j (spaces and comments allowed between). */
  const readArgs = (j: number, n: number): { ok: true; args: string[]; end: number } | { ok: false; end: number } => {
    const args: string[] = [];
    for (let k = 0; k < n; k++) {
      j = skipSpace(tex, j, end);
      const g = readGroup(tex, j, end);
      if (!g.ok) return { ok: false, end: tex[j] === "{" ? Math.max(g.end, j + 1) : j };
      args.push(g.inner);
      j = g.end;
    }
    return { ok: true, args, end: j };
  };

  while (true) {
    i = skipSpace(tex, i, end);
    if (i >= end) break;
    const line = lineOf(i);
    if (tex[i] === "}") {
      // A closing brace at the top level: the bullet just before it closed too early, so it
      // is unbalanced. Drop it rather than guess which brace was meant.
      if (lastBullet && lastBullet.entry.bullets[lastBullet.entry.bullets.length - 1] === lastBullet.bullet) {
        lastBullet.entry.bullets.pop();
        skipped.push({ reason: "unbalanced-braces", message: "A bullet whose braces don't balance was skipped, not repaired.", line: lastBullet.line, excerpt: excerpt(tex.slice(lastBullet.start, i + 1)) });
      } else {
        skipped.push({ reason: "stray-text", message: "A closing brace outside any known macro was not imported.", line, excerpt: "}" });
      }
      lastBullet = null;
      i++;
      continue;
    }
    lastBullet = null;
    if (tex[i] !== "\\") {
      // Stray text runs to the next macro, brace or line end, so a valid macro after it still reads.
      let stop = i;
      while (stop < end && tex[stop] !== "\\" && tex[stop] !== "}" && tex[stop] !== "\n") stop++;
      skipped.push({ reason: "stray-text", message: "Text outside any known macro was not imported.", line, excerpt: excerpt(tex.slice(i, stop)) });
      i = stop;
      continue;
    }
    const { name, end: afterName } = readMacro(tex, i);
    if (LIST_MACROS.has(name)) {
      // A closed item list ends its heading's bullets: a later list needs a recognized heading.
      if (name === "resumeItemListEnd") current = null;
      i = afterName;
      continue;
    }
    if (name === "resumeSubheading" || name === "resumeProjectHeading") {
      const wanted = kind === "experience" ? "resumeSubheading" : "resumeProjectHeading";
      const r = readArgs(afterName, name === "resumeSubheading" ? 4 : 2);
      if (!r.ok) {
        skipped.push({ reason: "unbalanced-braces", message: `A \\${name} whose braces don't balance was not imported, nor its bullets.`, line, name, excerpt: excerpt(tex.slice(i, r.end)) });
        current = null;
        i = r.end;
        continue;
      }
      i = r.end;
      if (name !== wanted) {
        skipped.push({ reason: "wrong-heading", message: `\\${name} inside the ${kind} section was not imported, nor its bullets.`, line, name });
        current = null;
        continue;
      }
      try {
        current = name === "resumeSubheading" ? experienceEntry(r.args, line, warnings) : projectEntry(r.args, line, warnings);
      } catch (e) {
        if (!(e instanceof FieldNotPlain)) throw e;
        skipped.push({ reason: "field-not-plain", message: `A \\${name} was not imported, nor its bullets. ${e.message}`, line, name });
        current = null;
        continue;
      }
      out.push(current);
      continue;
    }
    if (name === "resumeItem") {
      const j = skipSpace(tex, afterName, end);
      if (tex[j] !== "{") {
        skipped.push({ reason: "unbalanced-braces", message: "A \\resumeItem with no { argument was skipped.", line, excerpt: excerpt(tex.slice(i, j)) });
        i = j;
        continue;
      }
      const g = readGroup(tex, j, end);
      if (!g.ok) {
        skipped.push({ reason: "unbalanced-braces", message: "A bullet whose braces don't balance was skipped, not repaired.", line, excerpt: excerpt(tex.slice(i, g.end)) });
        i = Math.max(g.end, j + 1);
        continue;
      }
      const itemStart = i;
      i = g.end;
      if (!current) {
        skipped.push({ reason: "item-outside-entry", message: "A bullet before any heading was not imported.", line, excerpt: excerpt(g.inner) });
        continue;
      }
      const bullet: Bullet = { body: g.inner.trim(), format: "latex" };
      current.bullets.push(bullet);
      lastBullet = { entry: current, bullet, line, start: itemStart };
      continue;
    }
    // Unknown macro: report it, and skip its [options] and {arguments} when they balance.
    let j = afterName;
    for (;;) {
      const k = skipSpace(tex, j, end);
      if (tex[k] === "[") {
        const close = tex.indexOf("]", k);
        if (close < 0 || close >= end) break;
        j = close + 1;
      } else if (tex[k] === "{") {
        const g = readGroup(tex, k, end, false);
        if (!g.ok) break;
        j = g.end;
      } else break;
    }
    skipped.push({ reason: "unknown-macro", message: `Unknown macro \\${name} was not imported.`, line, name, excerpt: excerpt(tex.slice(i, j)) });
    i = j;
  }
  return out;
}

function experienceEntry(args: string[], line: number, warnings: ParseWarning[]): Entry {
  const [role, rawDates, org, fourth] = args;
  let d = unwrap(rawDates, "textbf");
  if (d === null && rawDates.trim() !== "") {
    warnings.push({ code: "heading-shape", message: "Experience dates are not wrapped in \\textbf{...}; the output will wrap them.", line });
    d = rawDates;
  }
  if (fourth.trim() !== "") {
    warnings.push({ code: "heading-shape", message: `The fourth \\resumeSubheading argument "${excerpt(fourth, 40)}" is not empty; the output writes {} there.`, line });
  }
  const e: Entry = { kind: "experience", title: field(role, "Role", line, warnings), org: field(org, "Company", line, warnings), bullets: [] };
  if (d !== null && d.trim() !== "") e.datesText = dates(d, line, warnings);
  return e;
}

function projectEntry(args: string[], line: number, warnings: ParseWarning[]): Entry {
  const [head, rawDate] = args;
  const e: Entry = { kind: "project", bullets: [] };
  const t = head.trim();
  const shapeWarning = (what: string) =>
    warnings.push({ code: "heading-shape", message: `Project heading ${what}; expected \\textbf{\\href{URL}{\\underline{NAME}}} $|$ TECH.`, line });

  let nameTex = t;
  let rest = "";
  if (t.startsWith("\\textbf")) {
    const g = readGroup(t, skipSpace(t, "\\textbf".length));
    if (g.ok) {
      nameTex = g.inner;
      rest = t.slice(g.end);
    } else shapeWarning("has unbalanced \\textbf");
  } else shapeWarning("is not wrapped in \\textbf");

  const n = nameTex.trim();
  if (n.startsWith("\\href")) {
    const gu = readGroup(n, skipSpace(n, "\\href".length));
    const gt = gu.ok ? readGroup(n, skipSpace(n, gu.end)) : gu;
    if (gu.ok && gt.ok && n.slice(gt.end).trim() === "") {
      e.url = gu.inner.trim();
      const problem = urlProblem(e.url);
      if (problem) warnings.push({ code: "url-not-safe", message: `The link ${e.url} can't be copied as written: ${problem} The import check fails until it's fixed in the source.`, line });
      const under = unwrap(gt.inner, "underline");
      if (under === null) shapeWarning("has a link name without \\underline");
      e.title = field(under ?? gt.inner, "Project name", line, warnings);
    } else {
      shapeWarning("has an unreadable \\href");
      e.title = field(n, "Project name", line, warnings);
    }
  } else e.title = field(n, "Project name", line, warnings);

  if (rest.trim() !== "") {
    const m = /^\s*\$\|\$\s*([\s\S]*)$/.exec(rest);
    if (m) e.tech = field(m[1], "Project tech", line, warnings);
    else {
      shapeWarning("has text after the name that doesn't start with $|$");
      e.tech = field(rest, "Project tech", line, warnings);
    }
  }

  if (rawDate.trim() !== "") {
    const d = unwrap(rawDate, "textbf");
    if (d === null) shapeWarning("date is not wrapped in \\textbf");
    const v = d ?? rawDate;
    if (v.trim() !== "") e.datesText = dates(v, line, warnings);
  }
  return e;
}
