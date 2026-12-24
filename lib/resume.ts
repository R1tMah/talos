// Resume Studio, slice 1: the pure parts (no React, no Supabase), so they can be unit tested.
// Nothing here calls a model or the network.

/**
 * The Copy as prompt wording for anyone who hasn't written their own (saving it unchanged keeps
 * following it, so a user's own saved wording is never replaced). Any profession: it asks for
 * edits to review, from the given resume only, and names what it must not make up.
 */
export const STARTER_PROMPT = `Here is a job description and my current resume. Suggest edits that would tailor my resume to this role, for me to review before I use any of them. For each edit, give the section, the current text, the suggested text, and why it fits this job better.

Use only what is already in my resume. Do not add achievements, numbers, employers, job titles, skills, qualifications or dates that are not there. If the job asks for something my resume does not show, list it separately as a gap instead of writing it in. Also list important words from the job description that my resume does not mention.

Company: {{company}}
Role: {{role}}

JOB DESCRIPTION
{{job_description}}

MY RESUME
{{resume}}`;

/** What fillPrompt fills in, for the prompt editor and Files & prompt. */
export const PROMPT_NOTE = "{{job_description}}, {{resume}}, {{company}} and {{role}} are filled in wherever they appear.";

export interface PromptValues {
  job_description: string;
  resume: string;
  company: string;
  role: string;
}

/**
 * Replaces {{job_description}}, {{resume}}, {{company}} and {{role}} everywhere they appear,
 * with the exact saved text. Any other {{...}} is left as it is. One pass, so a value that
 * itself contains "{{role}}" is never substituted again.
 */
export function fillPrompt(template: string, v: PromptValues): string {
  return template.replace(/\{\{(job_description|resume|company|role)\}\}/g, (_, k: keyof PromptValues) => v[k]);
}

/** Copy as prompt needs a job description with some text in it. */
export const hasJobDescription = (jd: string | null | undefined) => !!jd && jd.trim() !== "";

// ---- Search ----------------------------------------------------------------------------

/** Start and end of a highlight in a search snippet (Unicode private use, never HTML). */
export const MARK_START = "";
export const MARK_END = "";

/**
 * Whether a search goes to the substring fallback instead of English full-text search:
 * any word under three characters, or any character besides letters, digits and spaces
 * ("C++", "Go", "node.js"), since stemming would drop it.
 */
export function isSubstringSearch(q: string): boolean {
  const words = q.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  return words.some((w) => [...w].length < 3 || !/^[\p{L}\p{N}]+$/u.test(w));
}

export interface SnippetPart {
  text: string;
  hit: boolean;
}

/**
 * Splits a snippet on the highlight markers into plain-text parts. The app renders each
 * part as text (hits in a <mark>), so "<" or "&" in a job description stays text. A stray
 * or unclosed marker never hides text: it's dropped and the text kept.
 */
export function splitSnippet(snippet: string): SnippetPart[] {
  const out: SnippetPart[] = [];
  const push = (text: string, hit: boolean) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.hit === hit) last.text += text;
    else out.push({ text, hit });
  };
  let i = 0;
  while (i < snippet.length) {
    const s = snippet.indexOf(MARK_START, i);
    if (s < 0) {
      push(snippet.slice(i).replaceAll(MARK_END, ""), false);
      break;
    }
    push(snippet.slice(i, s).replaceAll(MARK_END, ""), false);
    const e = snippet.indexOf(MARK_END, s + 1);
    const inner = snippet.slice(s + 1, e < 0 ? snippet.length : e).replaceAll(MARK_START, "");
    push(inner, e >= 0);
    i = e < 0 ? snippet.length : e + 1;
  }
  return out;
}

/** "12 of 214 applications mention “kubernetes”" */
export function countLine(matches: number, total: number, q: string): string {
  return `${matches} of ${total} ${total === 1 ? "application" : "applications"} ${matches === 1 ? "mentions" : "mention"} “${q.trim()}”`;
}

// ---- PDF files ----------------------------------------------------------------------------

export const MAX_PDF_BYTES = 5 * 1024 * 1024;

export type PdfCheck = { ok: true } | { ok: false; reason: string };

/**
 * A resume upload must be a PDF by its content type and by its first bytes ("%PDF"),
 * and at most 5 MB. `head` is the file's first bytes (at least 4 to pass).
 */
export function checkPdf(file: { type: string; size: number }, head: Uint8Array): PdfCheck {
  if (file.size > MAX_PDF_BYTES) return { ok: false, reason: "That file is over 5 MB." };
  if (file.size === 0) return { ok: false, reason: "That file is empty." };
  const magic = head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
  if (file.type !== "application/pdf" || !magic) return { ok: false, reason: "That file isn't a PDF." };
  return { ok: true };
}

/**
 * Where a PDF goes in the 'resumes' bucket: the user's folder (the only one Storage lets them
 * write), the application's (or to-apply item's) id, then a fresh uuid. No name the user
 * chose ever appears in it.
 */
export const pdfPath = (userId: string, parentId: string, fileId: string) => `${userId}/${parentId}/${fileId}.pdf`;

// ---- PDF names -----------------------------------------------------------------------------
// The database names each attached PDF (resume_pdf_slug and resume_pdf_name in the slice 1
// migration, which also picks the _N). These mirror them for the unit tests, which also
// check that the prefix and accent table here match the migration's.

/** The start of every attached PDF's name. */
export const PDF_NAME_PREFIX = "ritvik_mahapatra_resume";

/** Accented Latin letters and what they become in a name, as the migration's translate(). */
export const SLUG_ACCENTS_FROM = "ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿ";
export const SLUG_ACCENTS_TO = "AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOOooooooUUUUuuuuYyy";

/**
 * A company as part of a file name: accents dropped, every run of anything but ASCII letters
 * and digits turned into one "_", lowercased, "_" trimmed from both ends, at most 60
 * characters. "Booz Allen Hamilton" → booz_allen_hamilton, "AT&T" → at_t; none left → company.
 */
export function companySlug(company: string): string {
  const from = [...SLUG_ACCENTS_FROM];
  const to = [...SLUG_ACCENTS_TO];
  const plain = [...company].map((c) => {
    const i = from.indexOf(c);
    return i < 0 ? c : to[i];
  }).join("");
  const trim = (x: string) => x.replace(/^_+|_+$/g, "");
  return trim(trim(plain.replace(/[^A-Za-z0-9]+/g, "_").toLowerCase()).slice(0, 60)) || "company";
}

/**
 * The n-th PDF name for a company on a day ("YYYY-MM-DD", the owner's date):
 * ritvik_mahapatra_resume_11_25_2026_ramp.pdf, then …_ramp_2.pdf, …_ramp_3.pdf.
 */
export function pdfName(company: string, day: string, n = 1): string {
  const [y, m, d] = day.split("-");
  return `${PDF_NAME_PREFIX}_${m}_${d}_${y}_${companySlug(company)}${n > 1 ? `_${n}` : ""}.pdf`;
}

/** "184 KB", "1.2 MB" */
export function fmtBytes(n: number | null | undefined): string {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// ---- Base resume text ----------------------------------------------------------------------

/**
 * What looks like contact details in a pasted base resume: emails, phone numbers, and
 * LinkedIn or GitHub profile links. The prompt shouldn't carry them, so Settings warns.
 */
export function contactDetails(text: string): string[] {
  const found = new Set<string>();
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) found.add("an email address");
  // 10+ digits, allowing spaces, dots, dashes, parentheses and a leading +.
  if (/(?:\+?\d[\s().-]*){10,}/.test(text)) found.add("a phone number");
  if (/linkedin\.com\/in\//i.test(text)) found.add("a LinkedIn link");
  if (/github\.com\/[\w-]+\/?(?:\s|$)/i.test(text)) found.add("a GitHub profile link");
  return [...found];
}

/** How long Retry may reuse an upload whose attach failed: well under a purge's one-day cutoff for stray uploads. */
export const REUSE_UPLOAD_MS = 60 * 60 * 1000;

/**
 * The uploaded path Retry should record, or null to upload the file again. An upload older
 * than an hour isn't reused, so a Retry from a tab left open for days can never attach a
 * file that a purge took for a stray upload and deleted.
 */
export const reuseUpload = (path: string | null, uploadedAt: number, now: number): string | null =>
  path && now - uploadedAt < REUSE_UPLOAD_MS ? path : null;
