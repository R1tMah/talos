// generate(): plain string substitution into the template. The same input always gives the
// same output, byte for byte. Only the macros shown in the spec's Output section are written.

import { endsInComment, escapePlain, latexArgumentProblem, urlProblem } from "./escape";
import { sectionKind } from "./parse";
import type { ParsedTemplate, SectionKey, Selection, SelectionBullet, SelectionEntry, TemplateTex } from "./types";

/** Titles written for a section key when sectionOrder holds the bare key (the DB default). */
export const DEFAULT_SECTION_TITLES: Readonly<Record<SectionKey, string>> = {
  education: "Education",
  experience: "Experience",
  projects: "Projects",
  skills: "Technical Skills",
};

/** The itemize wrapper around the skills lines (Jake's Resume template). */
export const SKILLS_OPEN = "\\begin{itemize}[leftmargin=0.15in, label={}]\n\\small{\\item{";
export const SKILLS_CLOSE = "}}\n\\end{itemize}";

const SECTION_KEYS: ReadonlySet<string> = new Set(["education", "experience", "projects", "skills"]);

/** Resolve one sectionOrder item (a title as written, or a bare key) to its kind and the title to write. */
export function resolveSection(item: string): { kind: SectionKey; title: string } | null {
  if (SECTION_KEYS.has(item)) return { kind: item as SectionKey, title: DEFAULT_SECTION_TITLES[item as SectionKey] };
  const kind = sectionKind(item);
  return kind ? { kind, title: item } : null;
}

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
/** A single hyphen (spaced or not) between two month/year endpoints, any case. */
const DATE_HYPHEN = new RegExp(`(\\b(?:${MONTH}|\\d{4}))([ \\t]*)-(?!-)([ \\t]*)(?=(?:${MONTH}|\\d{4}|Present|Current|Now)(?![A-Za-z]))`, "gi");

/**
 * Dates: escape, then write each en dash, and a single hyphen between months or years
 * ("May-August 2025", "may-aug 2025", "2024-2025", "May 2025 - Present"), as `--`.
 * Other hyphens ("2025 - part time", "Self-paced") stay.
 */
export function datesToTex(d: string): string {
  return escapePlain(d)
    .replace(/\u2013/g, "--")
    .replace(DATE_HYPHEN, (_m, left: string, sp1: string, sp2: string) => `${left}${sp1}--${sp2}`);
}

/**
 * A bullet's LaTeX: 'latex' verbatim, 'plain' escaped. When a raw body's last line ends in a
 * `%` comment, a line break follows it so the closing brace written next isn't commented out.
 */
export function bulletToTex(b: SelectionBullet): string {
  if (b.format !== "latex") return escapePlain(b.body);
  return endsInComment(b.body) ? b.body + "\n" : b.body;
}

function itemList(bullets: SelectionBullet[]): string {
  if (bullets.length === 0) return "";
  return "\n\\resumeItemListStart\n" + bullets.map((b) => `\\resumeItem{${bulletToTex(b)}}`).join("\n") + "\n\\resumeItemListEnd";
}

function experienceTex(e: SelectionEntry): string {
  const d = e.datesText ? `\\textbf{${datesToTex(e.datesText)}}` : "";
  return `\\resumeSubheading\n{${escapePlain(e.title ?? "")}}{${d}}\n{${escapePlain(e.org ?? "")}}{}` + itemList(e.bullets);
}

function projectTex(e: SelectionEntry): string {
  const name = escapePlain(e.title ?? "");
  const named = e.url ? `\\href{${e.url}}{\\underline{${name}}}` : name;
  const tech = e.tech ? ` $|$ ${escapePlain(e.tech)}` : "";
  const d = e.datesText ? `\\textbf{${datesToTex(e.datesText)}}` : "";
  return `\\resumeProjectHeading{\\textbf{${named}}${tech}}{${d}}` + itemList(e.bullets);
}

function listSection(blocks: string[]): string {
  return "\\resumeSubHeadingListStart\n\n" + blocks.join("\n\n") + "\n\n\\resumeSubHeadingListEnd";
}

/**
 * The sections only, in order, joined by one blank line. Sections with nothing to show are left
 * out, as are sectionOrder items whose kind is unknown and entries whose kind has no section.
 */
export function generateSections(sectionOrder: string[], selection: Selection): string {
  const order = selection.sectionOrder && selection.sectionOrder.length ? selection.sectionOrder : sectionOrder;
  const out: string[] = [];
  const done = new Set<SectionKey>();
  for (const item of order) {
    const s = resolveSection(item);
    if (!s || done.has(s.kind)) continue;
    done.add(s.kind);
    const head = `\\section{${s.title}}\n`;
    if (s.kind === "skills") {
      if (!selection.skillLines.length) continue;
      const lines = selection.skillLines.map((l) => `\\textbf{${escapePlain(l.category)}:} ${escapePlain(l.body)} \\\\`);
      out.push(head + SKILLS_OPEN + "\n" + lines.join("\n") + "\n" + SKILLS_CLOSE);
    } else if (s.kind === "education") {
      const raws = selection.entries.filter((e) => e.kind === "education").map((e) => e.rawTex ?? "");
      if (!raws.length) continue;
      out.push(head + raws.join("\n\n"));
    } else {
      const kind = s.kind === "experience" ? "experience" : "project";
      const entries = selection.entries.filter((e) => e.kind === kind);
      if (!entries.length) continue;
      out.push(head + listSection(entries.map(kind === "experience" ? experienceTex : projectTex)));
    }
  }
  return out.join("\n\n");
}

/**
 * The whole .tex: preamble, `\begin{document}`, header, each section in order, `\end{document}`.
 * Joins are normalized (trailing whitespace of the preamble and both ends of the header are
 * trimmed) so editing those text areas can't glue lines together. Ends with one newline.
 */
export function generate(template: TemplateTex, selection: Selection): string {
  const parts: string[] = [];
  const preamble = template.preambleTex.replace(/\s+$/, "");
  if (preamble) parts.push(preamble + "\n");
  parts.push("\\begin{document}\n");
  const header = template.headerTex.trim();
  if (header) parts.push(header + "\n\n");
  const sections = generateSections(template.sectionOrder, selection);
  if (sections) parts.push(sections + "\n\n");
  parts.push("\\end{document}\n");
  return parts.join("");
}

/** A parsed file's own content as a Selection, in file order (its base selection). */
export function selectionFromParsed(parsed: ParsedTemplate): Selection {
  const entries: SelectionEntry[] = [];
  for (const title of parsed.sectionOrder) {
    const s = resolveSection(title);
    if (!s) continue;
    if (s.kind === "experience") entries.push(...parsed.sections.experience.map(copyEntry));
    else if (s.kind === "projects") entries.push(...parsed.sections.projects.map(copyEntry));
    else if (s.kind === "education") entries.push(...parsed.sections.education.map(copyEntry));
  }
  return { sectionOrder: [...parsed.sectionOrder], entries, skillLines: parsed.sections.skills.map((l) => ({ ...l })) };
}

function copyEntry(e: SelectionEntry): SelectionEntry {
  return { ...e, bullets: e.bullets.map((b) => ({ ...b })) };
}

export interface CopyBlocker {
  entryIndex: number;
  /** The bullet's index, or null when the problem is the entry's url. */
  bulletIndex: number | null;
  message: string;
}

/**
 * What blocks Copy LaTeX: raw bullets that can't be written as one `{...}` argument
 * (unbalanced braces, or a trailing backslash), and project links that can't go inside
 * `\href{...}` as written. Copy LaTeX is blocked while this is non-empty.
 */
export function copyLatexBlockers(selection: Selection): CopyBlocker[] {
  const out: CopyBlocker[] = [];
  selection.entries.forEach((e, entryIndex) => {
    const u = e.kind === "project" && e.url ? urlProblem(e.url) : null;
    if (u) out.push({ entryIndex, bulletIndex: null, message: u });
    e.bullets.forEach((b, bulletIndex) => {
      const p = b.format === "latex" ? latexArgumentProblem(b.body) : null;
      if (p) out.push({ entryIndex, bulletIndex, message: p });
    });
  });
  return out;
}
