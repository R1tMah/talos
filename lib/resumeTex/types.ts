// Types for Resume Studio's LaTeX core. Pure data: no database ids are required anywhere,
// though a Selection may carry them so a frozen snapshot can point back at bank rows.

/** A user-titled section's entry kind: `custom:` then the title, tidied by customKind(). */
export type CustomKind = `custom:${string}`;

/**
 * The entry kinds, matching resume_entries.kind (resume_kind_ok): the three a .tex import knows,
 * certification, and a custom section per title. Only the first three ever come from parse().
 */
export type EntryKind = "experience" | "project" | "education" | "certification" | CustomKind;

/**
 * How a bullet body is stored, matching resume_bullets.format.
 * - "plain": typed text, escaped on output by escapePlain().
 * - "latex": raw LaTeX, output verbatim. Every imported bullet is "latex".
 */
export type BulletFormat = "plain" | "latex";

/** One bullet: the body exactly as typed (plain) or as written in the .tex (latex). */
export interface Bullet {
  body: string;
  format: BulletFormat;
}

/**
 * One resume entry, matching the resume_entries columns.
 * Text fields (title, org, tech, datesText) hold PLAIN text: the generator escapes them on output.
 * - experience: title = role, org = company, datesText = dates.
 * - project: title = project name, url = link, tech = the tech list after `$|$`, datesText = date.
 * - education: rawTex = the whole section block, verbatim and output verbatim; the other
 *   fields are unused on output (title may hold a disambiguating label, see merge()).
 * - certification: title = name, org = issuer, datesText = date, url = link.
 * - custom (`custom:<Section title>`): title, org = subtitle, datesText, url.
 * datesText stores an en dash (–) where the .tex had `--`; the generator writes `--` back.
 */
export interface Entry {
  kind: EntryKind;
  title?: string;
  org?: string;
  tech?: string;
  datesText?: string;
  /**
   * Project link, TeX-READY: exactly as written inside `\href{...}` and output verbatim.
   * For a link the user types, store escapeUrl(typed); copyLatexBlockers() flags one that isn't safe.
   */
  url?: string;
  rawTex?: string;
  bullets: Bullet[];
}

/** One skills line: `\textbf{<category>:} <body> \\`. Both fields are plain text, escaped on output. */
export interface SkillLine {
  category: string;
  body: string;
}

/** Section keys the .tex parser knows. `sectionKind()` maps a section title to one of these. */
export type SectionKey = "education" | "experience" | "projects" | "skills";

/**
 * What a section order item renders (resolveSection): a parser section, certifications, or a
 * custom section, which shows the custom entries whose title matches it.
 */
export type OutputSectionKind = SectionKey | "certifications" | "custom";

export type WarningCode =
  | "no-document" // no \begin{document}: no preamble or header in this file
  | "no-end-document" // no \end{document}
  | "missing-backslash" // a line starts with `section{` (no backslash); treated as a section
  | "placeholder-url" // a URL contains `your-link-here`
  | "starred-section" // a \section* (written back without the star)
  | "header-has-content" // the header holds resume macros, so a section command was probably missed
  | "url-not-safe" // a project link with an unescaped % or # (Copy LaTeX would block it)
  | "heading-shape" // a heading argument doesn't match the spec's shape
  | "skill-line-no-linebreak" // a skills line without the trailing `\\`
  | "entry-fields-differ" // merge: same entry key, different url/tech/raw text across files
  | "education-differs" // merge: the two files' Education blocks differ; both kept with a label
  | "duplicate-entry"; // merge: one file lists the same entry key twice

/** Something worth reporting that did not stop an item from importing. */
export interface ParseWarning {
  code: WarningCode;
  message: string;
  /** 1-based line in the source, when known. */
  line?: number;
  /** Which input the warning came from (set by merge()). */
  tag?: string;
}

export type SkipReason =
  | "unbalanced-braces" // a \resumeItem or heading whose braces don't balance: never repaired
  | "unknown-macro" // a macro the parser doesn't know
  | "unknown-section" // a \section the parser doesn't know
  | "duplicate-section" // a second section of a kind already seen
  | "stray-text" // text outside any known macro
  | "item-outside-entry" // a \resumeItem before any heading in its section
  | "wrong-heading" // e.g. \resumeProjectHeading inside Experience
  | "skill-line-shape" // a skills line not shaped `\textbf{Category:} list \\`
  | "field-not-plain"; // a heading or skills field uses a macro, so it can't be stored as plain text

/** Something the parser did NOT import, and why. */
export interface SkippedItem {
  reason: SkipReason;
  message: string;
  line?: number;
  /** The macro name or section title, when there is one. */
  name?: string;
  /** Up to 80 characters of the skipped source, for the dry-run report. */
  excerpt?: string;
  tag?: string;
}

/** The result of parse(): everything needed to build a template and its bank rows. */
export interface ParsedTemplate {
  /** True when the file had `\begin{document}`. False for a pasted fragment. */
  hasDocument: boolean;
  /** Everything above `\begin{document}`, verbatim ('' when hasDocument is false). */
  preambleTex: string;
  /** Everything after `\begin{document}` up to the first section, verbatim ('' when hasDocument is false). */
  headerTex: string;
  /**
   * The skills block's opening lines (`\begin{itemize}[...]` then `\small{\item{`), each trimmed
   * (comments kept), joined by a newline. '' when the skills section has no such opening, or there is none: the
   * generator then writes SKILLS_OPEN (Jake's default).
   */
  skillsOpenTex: string;
  /** Section titles as written in the file, in file order. Only known sections are listed. */
  sectionOrder: string[];
  /** Imported content, each list in file order. */
  sections: {
    experience: Entry[];
    projects: Entry[];
    education: Entry[];
    skills: SkillLine[];
  };
  warnings: ParseWarning[];
  skipped: SkippedItem[];
}

export interface SelectionBullet extends Bullet {
  /** Optional resume_bullets.id this bullet came from. Never needed to generate. */
  id?: string;
}

export interface SelectionEntry extends Omit<Entry, "bullets"> {
  /** Optional resume_entries.id. Never needed to generate. */
  id?: string;
  bullets: SelectionBullet[];
}

export interface SelectionSkillLine extends SkillLine {
  /** Optional resume_skill_lines.id. Never needed to generate. */
  id?: string;
}

/**
 * The frozen copy of what an application sent (application_resumes.selection), and the
 * builder's working draft. Self-contained: generate() needs nothing else but the template's
 * preamble and header.
 * - entries: in output order. The generator groups them by kind into their sections and keeps
 *   their relative order within each section.
 * - skillLines: in output order.
 * - sectionOrder: when present and non-empty, overrides the template's section order.
 */
export interface Selection {
  sectionOrder?: string[];
  entries: SelectionEntry[];
  skillLines: SelectionSkillLine[];
}

/** The template fields generate() reads. header_tex is the contact block. */
export interface TemplateTex {
  preambleTex: string;
  headerTex: string;
  /** The skills block's opening; '' or absent means SKILLS_OPEN. */
  skillsOpenTex?: string;
  sectionOrder: string[];
}
