// Job attachments: the checks and names the app makes before writing, with no database or
// browser access, so they can be unit tested. The database enforces the same rules
// (20261208150000_job_attachments.sql); these give a clear message before an upload.

/** The bucket's limit, as the migration sets it (file_size_limit 10485760). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/**
 * The types a file may have, with a short word for each. Mirrors job_attachment_types() in
 * the migration (a unit test checks they match). No HTML or SVG: nothing that could run
 * script when opened from a signed link.
 */
export const ATTACHMENT_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/gif": "GIF",
  "image/webp": "WebP",
  "image/heic": "HEIC",
  "image/heif": "HEIF",
  "application/msword": "Word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.apple.pages": "Pages",
  "application/vnd.oasis.opendocument.text": "ODT",
  "application/rtf": "RTF",
  "text/plain": "Text",
  "text/markdown": "Markdown",
  "text/csv": "CSV",
};

/** A file's extension and the type it means, for a browser that reports none or another name for it. */
const BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  heic: "image/heic", heif: "image/heif",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pages: "application/vnd.apple.pages",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
  txt: "text/plain", text: "text/plain", md: "text/markdown", markdown: "text/markdown", csv: "text/csv",
};

/** Other names browsers give the same types. */
const ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "text/rtf": "application/rtf",
  "text/x-markdown": "text/markdown",
  "application/x-iwork-pages-sffpages": "application/vnd.apple.pages",
};

/** For the file picker: every allowed type and extension. */
export const ATTACHMENT_ACCEPT = [...Object.keys(ATTACHMENT_TYPES), ...Object.keys(BY_EXTENSION).map((e) => `.${e}`)].join(",");

/**
 * The type to upload a file as, or null when it can't be attached. The browser's type when
 * it's one of ours (or another name for one); otherwise the extension decides, since phones
 * and some desktops report HEIC, Pages or Markdown files with no type or a generic one.
 */
export function attachmentType(file: { name: string; type: string }): string | null {
  const t = (file.type || "").toLowerCase().split(";")[0].trim();
  const named = ALIASES[t] ?? t;
  if (ATTACHMENT_TYPES[named]) return named;
  const ext = /\.([A-Za-z0-9]+)$/.exec(file.name)?.[1]?.toLowerCase();
  return (ext && BY_EXTENSION[ext]) || null;
}

export type AttachmentCheck = { ok: true; type: string } | { ok: false; reason: string };

/** Whether a file can be attached, and as what type. The reason names the file. */
export function checkAttachment(file: { name: string; type: string; size: number }): AttachmentCheck {
  const type = attachmentType(file);
  if (!type) return { ok: false, reason: `${file.name} can't be attached: use a PDF, image, Word or Pages document, or text file.` };
  if (file.size === 0) return { ok: false, reason: `${file.name} is empty.` };
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return { ok: false, reason: `${file.name} is ${(file.size / (1024 * 1024)).toFixed(1)} MB; the limit is 10 MB.` };
  }
  return { ok: true, type };
}

/**
 * Where a file goes in the 'job-attachments' bucket: the user's folder (the only one Storage
 * lets them write), the application's (or to-apply item's) id, then a fresh uuid. No name the
 * user chose ever appears in it.
 */
export const attachmentPath = (userId: string, parentId: string, fileId: string) => `${userId}/${parentId}/${fileId}`;

/**
 * Text typed into "Add note or link": a link when it's one web address and nothing else
 * (https:// added to a bare "example.com/…"), otherwise a note kept exactly as typed.
 * Null when there's nothing but spaces.
 */
export function classifyInfo(text: string): { kind: "link"; url: string } | { kind: "note"; body: string } | null {
  const t = text.trim();
  if (!t) return null;
  if (/\s/.test(t)) return { kind: "note", body: text };
  const url = normalizeLink(t);
  return url ? { kind: "link", url } : { kind: "note", body: text };
}

/**
 * A web address as stored: http(s) with a host that has a dot (or is localhost), no spaces.
 * "example.com/x" becomes "https://example.com/x". Null otherwise. Length isn't checked
 * here, so a long link is still taken as a link (and refused with a message, MAX_LINK_CHARS).
 */
export function normalizeLink(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : /^[\w-]+(\.[\w-]+)+(?::\d+)?([/?#]|$)/.test(t) ? `https://${t}` : null;
  if (!withScheme) return null;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return withScheme;
  } catch {
    return null;
  }
}

/** The longest link kept, as the migration's limit. */
export const MAX_LINK_CHARS = 8000;

/** "jobs.lever.co" from a stored link, for the row's second line. */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
}

/** "PDF", "Word", ... for a stored type; "File" for anything else. */
export const typeWord = (type: string | null | undefined) => (type && ATTACHMENT_TYPES[type]) || "File";

/** Whether a stored type opens in a browser tab (else it's downloaded). HEIC opens only in Safari, so it downloads. */
export const opensInBrowser = (type: string | null | undefined) =>
  !!type && ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp", "text/plain", "text/csv", "text/markdown"].includes(type);

/** "2 removed attachments and 1 stray upload no attachment uses", for the purge confirm step. */
export function attachmentPurgeWhat(p: { removed: number; leftover: number; orphans: number }): string {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (p.removed) parts.push(plural(p.removed, "removed attachment", "removed attachments"));
  if (p.leftover) parts.push(plural(p.leftover, "file left from an earlier purge", "files left from an earlier purge"));
  if (p.orphans) parts.push(plural(p.orphans, "stray upload no attachment uses", "stray uploads no attachment uses"));
  return parts.length <= 1 ? (parts[0] ?? "nothing") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
