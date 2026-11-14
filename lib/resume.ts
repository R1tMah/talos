// Resume Studio, slice 1: the pure parts (no React, no Supabase), so they can be unit tested.
// Nothing here calls a model or the network.

/** The Copy as prompt wording until the owner writes their own in Settings > Resumes. */
export const STARTER_PROMPT = `Here is a job description and my current resume. Make a table of the changes I should consider to tailor my resume to this role. Columns: the section, the current bullet, why it may not match this job, and a suggested change. Also list the keywords in the job description that my resume does not mention. Do not invent experience.

JOB DESCRIPTION
{{job_description}}

MY RESUME
{{resume}}`;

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

/** Where a PDF goes in the 'resumes' bucket. The file's own name never appears in it. */
export const pdfPath = (applicationId: string, fileId: string) => `${applicationId}/${fileId}.pdf`;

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
