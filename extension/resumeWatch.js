// Pure helpers for the resume hand-off (background.js): after a job is saved from the popup,
// the next resume PDF downloaded from Overleaf is attached to that job in TALOS.

/** How long after saving a job its resume is still picked up. */
export const TARGET_MS = 2 * 60 * 60 * 1000;
/** TALOS's limit (attach_resume_pdf). */
export const MAX_PDF_BYTES = 5 * 1024 * 1024;

/** Overleaf's own sites and the one it serves compiled PDFs from. Same as the manifest's host permissions. */
const OVERLEAF_HOSTS = ["overleaf.com", "overleafusercontent.com"];

export function isOverleaf(url) {
  let u;
  try {
    u = new URL(String(url ?? ""));
  } catch {
    return false;
  }
  return u.protocol === "https:" && !u.username && !u.password && OVERLEAF_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
}

/** The address a finished download came from, when it's a PDF from Overleaf; else null. */
export function overleafPdfUrl(item) {
  if (!item || item.state !== "complete") return null;
  const url = item.finalUrl || item.url;
  if (!isOverleaf(url)) return null;
  return item.mime === "application/pdf" || /\.pdf$/i.test(String(item.filename || "")) ? url : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The job a save left for its resume, while it's still fresh; else null. */
export function liveTarget(t, now) {
  if (!t || typeof t !== "object") return null;
  if ((t.kind !== "application" && t.kind !== "to_apply") || !UUID.test(String(t.id)) || typeof t.at !== "number") return null;
  if (now < t.at || now - t.at > TARGET_MS) return null;
  return { kind: t.kind, id: t.id, company: String(t.company ?? ""), role: String(t.role ?? ""), at: t.at };
}

/** What a save stores for its resume: the job TALOS named in its answer. */
export const targetFrom = (row, now) => ({ kind: row.kind, id: row.id, company: row.company, role: row.role, at: now });

export const looksLikePdf = (b) => b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d; // %PDF-

export const resumeEndpoint = (base, t) => `${base}/api/extension/resume?kind=${encodeURIComponent(t.kind)}&id=${encodeURIComponent(t.id)}`;
