// Pure helpers for the resume hand-off (background.js): after a job is saved from the popup,
// the next resume PDF downloaded (from Overleaf, or any site when the user chose that) is
// attached to that job in TALOS.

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

// "Attach resumes" (0.4.2), chrome.storage.local `resumeWatch`: off, Overleaf downloads only,
// or any PDF download. Off unless the user turns it on (see modeOnInstall for upgrades).
export const RESUME_MODES = ["off", "overleaf", "any"];

export const resumeMode = (v) => (RESUME_MODES.includes(v) ? v : "off");

/**
 * The setting to store when the extension is installed or updated, or null to leave it. An
 * install updated from before 0.4.2 has no setting and was attaching Overleaf PDFs: it keeps
 * doing so. A new install stays off.
 */
export const modeOnInstall = (reason, stored) => (reason === "update" && stored === undefined ? "overleaf" : null);

const isPdfDownload = (item) => item.mime === "application/pdf" || /\.pdf$/i.test(String(item.filename || ""));

/**
 * What a finished download is to the resume hand-off, or null to ignore it without reading it.
 * overleaf: fetched again with the Overleaf sign-in, as before 0.4.2. web: any other http(s)
 * address, fetched again without cookies (mode "any" only). unreadable: a PDF with no address
 * the extension can fetch (made in the page, a local file): the user attaches it in TALOS.
 */
export function resumeSource(item, mode) {
  if (mode !== "overleaf" && mode !== "any") return null;
  if (!item || item.state !== "complete" || !isPdfDownload(item)) return null;
  const overleaf = overleafPdfUrl(item);
  if (overleaf) return { kind: "overleaf", url: overleaf };
  if (mode !== "any") return null;
  let u;
  try {
    u = new URL(String(item.finalUrl || item.url || ""));
  } catch {
    return { kind: "unreadable", from: "" };
  }
  if ((u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password) return { kind: "web", url: u.href, from: u.hostname };
  return { kind: "unreadable", from: "" };
}

/** The popup's line after a save, for the current setting. */
export function resumeNote(mode) {
  if (mode === "overleaf") return "Your next resume PDF downloaded from Overleaf in the next 2 hours attaches to this job.";
  if (mode === "any") return "Your next PDF download in the next 2 hours attaches to this job as its resume.";
  return "";
}

/** The job's page in TALOS, where a resume the extension couldn't read can be attached by hand. */
export const jobPageUrl = (base, t) => (t.kind === "application" ? `${base}/tabs/applications/${t.id}` : `${base}/tabs/applications/to-apply/${t.id}`);

/**
 * A notification button's job, from what was stored with it: Undo of an attach (a bare action
 * id, as before 0.4.2) or opening the job in TALOS.
 */
export function notificationAction(stored) {
  if (typeof stored === "string" && stored) return { undo: stored };
  if (stored && typeof stored === "object" && typeof stored.open === "string" && /^https?:\/\//.test(stored.open)) return { open: stored.open };
  return null;
}
