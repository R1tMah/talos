// generate(): plain string substitution into the template. The same input always gives the
// same output, byte for byte. Only the macros shown in the spec's Output section are written.

import { entrySection } from "./entrySection";
import { endsInComment, escapePlain, latexArgumentProblem, urlProblem } from "./escape";
import { sectionKind } from "./parse";
import { sectionName } from "./sectionName";
import { sectionTitleKey } from "./sectionTitleKey";
import type { OutputSectionKind, ParsedTemplate, Selection, SelectionBullet, SelectionEntry, TemplateTex } from "./types";

/**
 * The itemize wrapper around the skills lines (Jake's Resume template). A template's own
 * skillsOpenTex, when non-blank, replaces SKILLS_OPEN; the close is always SKILLS_CLOSE.
 */
export const SKILLS_OPEN = "\\begin{itemize}[leftmargin=0.15in, label={}]\n\\small{\\item{";
export const SKILLS_CLOSE = "}}\n\\end{itemize}";

/** The skills opening to write: the template's own (trimmed) when it has one, else SKILLS_OPEN. */
export function skillsOpen(skillsOpenTex?: string): string {
  const own = (skillsOpenTex ?? "").trim();
  return own || SKILLS_OPEN;
}

/** Titles that mean the certifications section. Not parser aliases: a .tex import never reads one. */
const CERTIFICATION_TITLES = new Set([
  "certifications", "certification", "certificates", "licenses", "licensure",
  "licenses & certifications", "licenses and certifications", "certifications & licenses", "certifications and licenses",
]);

/**
 * Resolve one sectionOrder item, a section title as written: a parser section (by sectionKind's
 * exact aliases), certifications, or else a custom section, which shows the custom entries whose
 * title matches it (sectionTitleKey). `key` is what entries are matched by (entrySection()). The
 * title is written back verbatim, so `\section{experience}` stays lowercase. The DB column's
 * default keys ('education', 'experience', 'projects', 'skills') are titles too, so a template made
 * without an import writes them as they are. Null only for a blank item.
 */
export function resolveSection(item: string): { kind: OutputSectionKind; title: string; key: string } | null {
  const t = sectionTitleKey(item);
  if (!t) return null;
  const kind = sectionKind(item);
  if (kind) return { kind, title: item, key: kind };
  if (CERTIFICATION_TITLES.has(t)) return { kind: "certifications", title: item, key: "certifications" };
  return { kind: "custom", title: item, key: `custom:${t}` };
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

/** One line, project-shaped: the name (a link when there is one), then ` $|$ ` and the second field. */
function oneLineTex(e: SelectionEntry, second: string | undefined): string {
  const name = escapePlain(e.title ?? "");
  const named = e.url ? `\\href{${e.url}}{\\underline{${name}}}` : name;
  const after = second ? ` $|$ ${escapePlain(second)}` : "";
  const d = e.datesText ? `\\textbf{${datesToTex(e.datesText)}}` : "";
  return `\\resumeProjectHeading{\\textbf{${named}}${after}}{${d}}` + itemList(e.bullets);
}

/** A certification: name and issuer on one line, with its date. */
function certificationTex(e: SelectionEntry): string {
  return oneLineTex(e, e.org);
}

/** A custom section's entry: with a subtitle, two lines like an experience; without, one line. */
function customTex(e: SelectionEntry): string {
  if (!e.org) return oneLineTex(e, undefined);
  const name = escapePlain(e.title ?? "");
  const named = e.url ? `\\href{${e.url}}{\\underline{${name}}}` : name;
  const d = e.datesText ? `\\textbf{${datesToTex(e.datesText)}}` : "";
  return `\\resumeSubheading\n{${named}}{${d}}\n{${escapePlain(e.org)}}{}` + itemList(e.bullets);
}

function listSection(blocks: string[]): string {
  return "\\resumeSubHeadingListStart\n\n" + blocks.join("\n\n") + "\n\n\\resumeSubHeadingListEnd";
}

/**
 * The sections only, in order, joined by one blank line. Sections with nothing to show are left
 * out, as are sectionOrder items whose kind is unknown and entries whose kind has no section.
 */
export function generateSections(sectionOrder: string[], selection: Selection, skillsOpenTex?: string): string {
  const order = selection.sectionOrder && selection.sectionOrder.length ? selection.sectionOrder : sectionOrder;
  const out: string[] = [];
  const done = new Set<string>();
  for (const item of order) {
    const s = resolveSection(item);
    if (!s || done.has(s.key)) continue;
    done.add(s.key);
    const head = `\\section{${s.title}}\n`;
    if (s.kind === "skills") {
      if (!selection.skillLines.length) continue;
      const lines = selection.skillLines.map((l) => `\\textbf{${escapePlain(l.category)}:} ${escapePlain(l.body)} \\\\`);
      out.push(head + skillsOpen(skillsOpenTex) + "\n" + lines.join("\n") + "\n" + SKILLS_CLOSE);
    } else if (s.kind === "education") {
      const raws = selection.entries.filter((e) => e.kind === "education").map((e) => e.rawTex ?? "");
      if (!raws.length) continue;
      out.push(head + raws.join("\n\n"));
    } else {
      const entries = selection.entries.filter((e) => entrySection(e.kind) === s.key);
      if (!entries.length) continue;
      const tex = s.kind === "experience" ? experienceTex : s.kind === "projects" ? projectTex : s.kind === "certifications" ? certificationTex : customTex;
      out.push(head + listSection(entries.map(tex)));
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
  const sections = generateSections(template.sectionOrder, selection, template.skillsOpenTex);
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
 * (unbalanced braces, or a trailing backslash), project links that can't go inside
 * `\href{...}` as written, and, when a section order is known (selection.sectionOrder, else
 * `templateSectionOrder`), entries whose kind has no section in it, which would be silently
 * left out. Copy LaTeX is blocked while this is non-empty.
 */
export function copyLatexBlockers(selection: Selection, templateSectionOrder?: string[]): CopyBlocker[] {
  const out: CopyBlocker[] = [];
  const order = selection.sectionOrder && selection.sectionOrder.length ? selection.sectionOrder : templateSectionOrder;
  const keys = order ? new Set(order.map((t) => resolveSection(t)?.key)) : null;
  selection.entries.forEach((e, entryIndex) => {
    const key = entrySection(e.kind);
    if (keys && (!key || !keys.has(key))) {
      out.push({ entryIndex, bulletIndex: null, message: `This resume has no ${sectionName(e.kind)} section, so this entry would be left out. Add the section first.` });
    }
    const u = e.url && e.kind !== "experience" && e.kind !== "education" ? urlProblem(e.url) : null;
    if (u) out.push({ entryIndex, bulletIndex: null, message: u });
    e.bullets.forEach((b, bulletIndex) => {
      const p = b.format === "latex" ? latexArgumentProblem(b.body) : null;
      if (p) out.push({ entryIndex, bulletIndex, message: p });
    });
  });
  return out;
}
