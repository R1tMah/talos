// Rule-based extraction for "Send this job to TALOS". Pure: it takes plain inputs the popup
// gathered from the page (JSON-LD texts, title, selected text, main text) and returns the
// preview's fields. No DOM, no network, no model. A field it can't read is left blank for the
// owner to fill: never a guess (spec principle 2).

export const MAX_DESCRIPTION = 50000;

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };

/** Decodes HTML entities (named ones above, and numeric &#39; / &#x27;). Unknown ones are left as written. */
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    const v = NAMED[e.toLowerCase()];
    return v === undefined ? m : v;
  });
}

/** A short field (company, role): entities decoded, any tags dropped, whitespace collapsed. */
function clean(v) {
  if (typeof v !== "string") return "";
  return decodeEntities(decodeEntities(v).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

const isJobPosting = (o) => {
  const t = o && o["@type"];
  return t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"));
};

/** Every object in a JSON-LD value: arrays, @graph and nested objects, depth-limited. */
function walk(v, out, depth) {
  if (depth > 8 || v == null || typeof v !== "object") return;
  if (Array.isArray(v)) {
    for (const x of v) walk(x, out, depth + 1);
    return;
  }
  out.push(v);
  for (const k of Object.keys(v)) walk(v[k], out, depth + 1);
}

/**
 * Company and role from the first JobPosting in the page's JSON-LD blocks. Blank where absent.
 * @param {string[]} texts
 */
export function fromJsonLd(texts) {
  for (const text of texts || []) {
    let data;
    try {
      data = JSON.parse(String(text).trim());
    } catch {
      continue;
    }
    const objects = [];
    walk(data, objects, 0);
    const job = objects.find(isJobPosting);
    if (!job) continue;
    const org = job.hiringOrganization;
    const company = clean(typeof org === "string" ? org : Array.isArray(org) ? org[0] && org[0].name : org && org.name);
    const role = clean(job.title);
    return { company, role };
  }
  return { company: "", role: "" };
}

/**
 * Company and role from the tab title, only for unambiguous shapes:
 *   "Job Application for <role> at <company>"   (Greenhouse)
 *   "<role> @ <company>"                         (Ashby and others)
 *   "<role> at <company>"                        (exactly one " at ")
 * Each may end in " | <site>" or " - <site>" only for the Greenhouse shape. Anything else
 * ("Role - Company | Site", "Company - Role", plain "Careers") is left blank: which side is
 * the company can't be told by rule.
 */
export function fromTitle(title) {
  const t = clean(title);
  if (!t) return { company: "", role: "" };
  let m = t.match(/^Job Application for (.+?) at (.+?)(?:\s+[|–—-]\s+.*)?$/i);
  if (m) return { role: m[1].trim(), company: m[2].trim() };
  if (/[|–—]|\s-\s/.test(t)) return { company: "", role: "" };
  m = t.match(/^([^@]+?)\s+@\s+([^@]+)$/);
  if (m) return { role: m[1].trim(), company: m[2].trim() };
  const parts = t.split(/\s+at\s+/i);
  if (parts.length === 2 && parts[0].trim() && parts[1].trim()) return { role: parts[0].trim(), company: parts[1].trim() };
  return { company: "", role: "" };
}

/** Cuts text at the limit without splitting a surrogate pair. */
function cutAt(text, max) {
  if (text.length <= max) return { text, cut: false };
  let out = text.slice(0, max);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return { text: out, cut: true };
}

/**
 * The preview's fields. JSON-LD first, then the title, per field; blank if neither has it.
 * The description is the selected text if there is any (kept as selected), otherwise the
 * page's main text; either is cut at 50,000 characters, and `cut` says so.
 * @param {{ url?: string, title?: string, jsonLd?: string[], selection?: string, mainText?: string }} [input]
 */
export function extractJob({ url = "", title = "", jsonLd = [], selection = "", mainText = "" } = {}) {
  const ld = fromJsonLd(jsonLd);
  const tt = fromTitle(title);
  const hasSelection = typeof selection === "string" && selection.trim() !== "";
  // Page text: leading space dropped before the cut, trailing space after it, so text that
  // runs past the limit is always reported as cut.
  const source = hasSelection ? selection : typeof mainText === "string" ? mainText.trimStart() : "";
  const c = cutAt(source, MAX_DESCRIPTION);
  const text = hasSelection ? c.text : c.text.trimEnd();
  const cut = c.cut;
  return {
    company: ld.company || tt.company,
    role: ld.role || tt.role,
    url: typeof url === "string" ? url : "",
    description: text,
    descriptionSource: hasSelection ? "selection" : "page",
    chars: text.length,
    cut,
  };
}

/** LinkedIn and its subdomains: the extension never reads or saves from there. */
export function isLinkedIn(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    return host === "linkedin.com" || host.endsWith(".linkedin.com");
  } catch {
    return false;
  }
}

/** Only ordinary web pages can be read (not chrome://, the Web Store, file:// and so on). */
export function isReadablePage(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    return u.hostname !== "chrome.google.com" && u.hostname !== "chromewebstore.google.com";
  } catch {
    return false;
  }
}
