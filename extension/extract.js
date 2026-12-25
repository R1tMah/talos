// Rule-based extraction for "Send this job to TALOS". Pure: it takes plain inputs the popup
// gathered from the page (JSON-LD texts, title, selected text, main text) and returns the
// preview's fields. No DOM, no network, no model. A field it can't read is left blank for the
// owner to fill: never a guess (spec principle 2).
//
// Nothing here is about one profession or one kind of site: schema.org JobPosting data is what
// hospital, school, retail, government and tech boards alike publish for search engines, and a
// page without it still gives its link and its text (docs/recruiting/capture-contract.md §1).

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

const first = (v) => (Array.isArray(v) ? v[0] : v);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** One place: its address's town, region and country, as written, without repeats. */
function placeText(place) {
  const p = first(place);
  if (typeof p === "string") return clean(p);
  if (!p || typeof p !== "object") return "";
  const a = first(p.address);
  if (typeof a === "string") return clean(a);
  if (!a || typeof a !== "object") return clean(p.name);
  const country = typeof a.addressCountry === "string" ? a.addressCountry : a.addressCountry && a.addressCountry.name;
  const parts = [a.addressLocality, a.addressRegion, country].map(clean).filter(Boolean);
  return parts.filter((x, i) => parts.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i).join(", ");
}

/**
 * Where the job is: every jobLocation (joined with "; "), and "Remote" when jobLocationType is
 * TELECOMMUTE. Cut to TALOS's 200 characters.
 */
function locationOf(job) {
  const places = list(job.jobLocation).map(placeText).filter(Boolean);
  const remote = list(job.jobLocationType).some((t) => String(t).toUpperCase() === "TELECOMMUTE");
  const text = [...(remote ? ["Remote"] : []), ...places.filter((x, i) => places.indexOf(x) === i)].join("; ");
  return text.length > 200 ? text.slice(0, 200).trimEnd() : text;
}

const EMPLOYMENT = {
  FULL_TIME: "Full-time", PART_TIME: "Part-time", CONTRACTOR: "Contract", TEMPORARY: "Temporary",
  INTERN: "Internship", VOLUNTEER: "Volunteer", PER_DIEM: "Per diem",
};

/** schema.org's employment types in TALOS's words (Full-time, Part-time, …); other text as written; OTHER dropped. */
function employmentOf(job) {
  const out = [];
  for (const t of list(job.employmentType)) {
    const raw = clean(t);
    const key = raw.toUpperCase().replace(/[\s-]+/g, "_");
    const word = EMPLOYMENT[key] || (key === "OTHER" ? "" : raw);
    if (word && !out.includes(word)) out.push(word);
  }
  const text = out.join(", ");
  return text.length > 100 ? text.slice(0, 100).trimEnd() : text;
}

/** A JobPosting description (usually HTML) as plain text: paragraphs and list items on their own lines. */
export function postingText(v) {
  if (typeof v !== "string") return "";
  const html = decodeEntities(v);
  const text = html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "\n- ")
    .replace(/<\/\s*(p|div|ul|ol|h[1-6]|tr)\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(text)
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n+- /g, "\n- ")
    .trim();
}

/**
 * Everything the first JobPosting in the page's JSON-LD blocks says that a capture takes:
 * company, role, location, employment type and description. Blank where absent.
 * @param {string[]} texts
 */
export function postingFromJsonLd(texts) {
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
    return {
      company: clean(typeof org === "string" ? org : Array.isArray(org) ? org[0] && org[0].name : org && org.name),
      role: clean(job.title),
      location: locationOf(job),
      employmentType: employmentOf(job),
      description: postingText(job.description),
    };
  }
  return { company: "", role: "", location: "", employmentType: "", description: "" };
}

/**
 * Company and role from the first JobPosting in the page's JSON-LD blocks. Blank where absent.
 * @param {string[]} texts
 */
export function fromJsonLd(texts) {
  const { company, role } = postingFromJsonLd(texts);
  return { company, role };
}

/** A JobPosting description shorter than this is taken as a teaser, and the page text is used instead. */
export const MIN_POSTING_DESCRIPTION = 200;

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
 * Location and employment type come only from JSON-LD. The description is the selected text if
 * there is any (kept as selected), else the posting's own JSON-LD description when it's a full
 * one (at least MIN_POSTING_DESCRIPTION characters: it has no menus or footers), else the page's
 * main text; any of them is cut at 50,000 characters, and `cut` says so. A page with nothing
 * readable gives its link and blanks.
 * @param {{ url?: string, title?: string, jsonLd?: string[], selection?: string, mainText?: string }} [input]
 */
export function extractJob({ url = "", title = "", jsonLd = [], selection = "", mainText = "" } = {}) {
  const ld = postingFromJsonLd(jsonLd);
  const tt = fromTitle(title);
  const hasSelection = typeof selection === "string" && selection.trim() !== "";
  const usePosting = !hasSelection && ld.description.length >= MIN_POSTING_DESCRIPTION;
  // Page text: leading space dropped before the cut, trailing space after it, so text that
  // runs past the limit is always reported as cut.
  const source = hasSelection ? selection : usePosting ? ld.description : typeof mainText === "string" ? mainText.trimStart() : "";
  const c = cutAt(source, MAX_DESCRIPTION);
  const text = hasSelection ? c.text : c.text.trimEnd();
  const cut = c.cut;
  return {
    company: ld.company || tt.company,
    role: ld.role || tt.role,
    url: typeof url === "string" ? url : "",
    location: ld.location,
    employmentType: ld.employmentType,
    description: text,
    descriptionSource: hasSelection ? "selection" : usePosting ? "posting" : "page",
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
