// The Chrome extension itself (extension/): the rule-based extractor (spec tests 1-3, 12),
// its settings, and static checks on the manifest and the popup (spec 6, tests 13-14).

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeEntities, extractJob, fromJsonLd, fromTitle, isLinkedIn, isReadablePage, MAX_DESCRIPTION, MIN_POSTING_DESCRIPTION, postingFromJsonLd, postingText } from "../../extension/extract.js";
import { ALLOWED_BASES, DEFAULT_BASE, normalizeBase, validToken } from "../../extension/settings.js";

const dir = new URL("../../extension/", import.meta.url).pathname;
const read = (f: string) => readFileSync(`${dir}${f}`, "utf8");

// ---- Extraction ------------------------------------------------------------------------------
const posting = (o: Record<string, unknown>) => JSON.stringify({ "@context": "https://schema.org", "@type": "JobPosting", ...o });

describe("extract: JobPosting JSON-LD (spec 1)", () => {
  it("pre-fills company and role from JobPosting", () => {
    const f = extractJob({ url: "https://boards.example.com/1", title: "Careers", jsonLd: [posting({ title: "Software Engineer, Payments", hiringOrganization: { "@type": "Organization", name: "Stripe" } })] });
    expect(f).toMatchObject({ company: "Stripe", role: "Software Engineer, Payments", url: "https://boards.example.com/1" });
  });
  it("finds it inside an array, an @graph, or among other blocks", () => {
    expect(fromJsonLd([JSON.stringify([{ "@type": "WebSite" }, { "@type": "JobPosting", title: "SRE", hiringOrganization: { name: "Ramp" } }])])).toEqual({ company: "Ramp", role: "SRE" });
    expect(fromJsonLd([JSON.stringify({ "@graph": [{ "@type": "Organization" }, { "@type": ["JobPosting"], title: "ML Engineer", hiringOrganization: "Figma" }] })])).toEqual({ company: "Figma", role: "ML Engineer" });
    expect(fromJsonLd(["not json {", JSON.stringify({ "@type": "BreadcrumbList" }), posting({ title: "PM", hiringOrganization: { name: "Notion" } })])).toEqual({ company: "Notion", role: "PM" });
  });
  it("decodes HTML entities and drops tags in values", () => {
    expect(fromJsonLd([posting({ title: "R&amp;D Engineer &#8211; C&#x2B;&#x2B;", hiringOrganization: { name: "AT&amp;T&nbsp;Labs" } })])).toEqual({ company: "AT&T Labs", role: "R&D Engineer – C++" });
    expect(fromJsonLd([posting({ title: "<b>Backend</b>  Engineer", hiringOrganization: { name: "X" } })]).role).toBe("Backend Engineer");
    expect(decodeEntities("&unknown; &#0; &lt;")).toBe("&unknown; &#0; <");
  });
  it("JSON-LD wins per field; the title fills only what it lacks", () => {
    expect(extractJob({ title: "Job Application for Data Engineer at Acme", jsonLd: [posting({ hiringOrganization: { name: "Acme Corp" } })] })).toMatchObject({ company: "Acme Corp", role: "Data Engineer" });
  });
});

describe("extract: any profession, any board (9G-03)", () => {
  const nurse = posting({
    title: "Registered Nurse – Med/Surg (Nights)",
    hiringOrganization: { "@type": "Organization", name: "St. Mary&#39;s Medical Center" },
    jobLocation: [{ "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "Denver", addressRegion: "CO", addressCountry: { "@type": "Country", name: "US" } } }],
    employmentType: ["FULL_TIME", "PER_DIEM"],
  });
  it("reads location and employment type in TALOS's words", () => {
    expect(postingFromJsonLd([nurse])).toMatchObject({ company: "St. Mary's Medical Center", role: "Registered Nurse – Med/Surg (Nights)", location: "Denver, CO, US", employmentType: "Full-time, Per diem" });
  });
  it("remote, several places, a plain-text address, free-text and OTHER types", () => {
    const p = postingFromJsonLd([posting({
      title: "Store Associate", hiringOrganization: "Corner Market",
      jobLocationType: "TELECOMMUTE",
      jobLocation: [{ address: { addressLocality: "Austin", addressRegion: "TX" } }, { address: "12 High St, Leeds" }, { address: { addressLocality: "Austin", addressRegion: "TX" } }],
      employmentType: ["part time", "OTHER", "Seasonal"],
    })]);
    expect(p).toMatchObject({ location: "Remote; Austin, TX; 12 High St, Leeds", employmentType: "Part-time, Seasonal" });
  });
  it("leaves location and type blank when the posting doesn't say", () => {
    expect(extractJob({ jsonLd: [posting({ title: "Teacher", hiringOrganization: { name: "Lakeside Schools" } })] })).toMatchObject({ location: "", employmentType: "" });
  });
  it("a posting's own full description is used before the page text, as plain lines", () => {
    const body = `<p>Lakeside Schools seeks a Grade 3 teacher.</p><ul><li>State certification</li><li>Two years&#39; classroom experience</li></ul>${"<p>We value every learner.</p>".repeat(8)}`;
    const f = extractJob({ jsonLd: [posting({ title: "Grade 3 Teacher", hiringOrganization: { name: "Lakeside Schools" }, description: body })], mainText: "Menu Home Jobs Footer" });
    expect(f.descriptionSource).toBe("posting");
    expect(f.description.startsWith("Lakeside Schools seeks a Grade 3 teacher.\n- State certification\n- Two years' classroom experience\n")).toBe(true);
    expect(f.description).not.toMatch(/[<>]/);
  });
  it("a short teaser description loses to the page text, and a selection beats both", () => {
    const ld = [posting({ title: "Cashier", hiringOrganization: { name: "Corner Market" }, description: "Join us!" })];
    expect(extractJob({ jsonLd: ld, mainText: "Full page text" })).toMatchObject({ descriptionSource: "page", description: "Full page text" });
    expect("Join us!".length).toBeLessThan(MIN_POSTING_DESCRIPTION);
    const long = [posting({ title: "Cashier", hiringOrganization: { name: "Corner Market" }, description: "x".repeat(300) })];
    expect(extractJob({ jsonLd: long, selection: "Just this", mainText: "page" })).toMatchObject({ descriptionSource: "selection", description: "Just this" });
  });
  it("escaped HTML in a description is read as HTML", () => {
    expect(postingText("&lt;p&gt;Lift 25 lb&lt;/p&gt;&lt;p&gt;Weekends&lt;/p&gt;")).toBe("Lift 25 lb\nWeekends");
  });
  it("an unsupported page gives its link and blanks, never an error", () => {
    expect(extractJob({ url: "https://intranet.example/jobs?id=9", title: "Openings | Our Clinic", jsonLd: ["{broken"], mainText: "" }))
      .toMatchObject({ url: "https://intranet.example/jobs?id=9", company: "", role: "", location: "", employmentType: "", description: "" });
    expect(extractJob({ url: "https://x.example/" })).toMatchObject({ url: "https://x.example/", company: "", description: "" });
  });
});

describe("extract: title fallback, blanks stay blank (spec 2)", () => {
  it.each([
    ["Job Application for Software Engineer at Stripe", "Stripe", "Software Engineer"],
    ["Job Application for Software Engineer at Stripe - Greenhouse", "Stripe", "Software Engineer"],
    ["Senior Engineer @ Linear", "Linear", "Senior Engineer"],
    ["Backend Engineer at Ramp", "Ramp", "Backend Engineer"],
  ])("%s", (title, company, role) => expect(fromTitle(title)).toEqual({ company, role }));
  it.each([
    "Software Engineer - Stripe | Careers",
    "Stripe - Software Engineer",
    "Careers",
    "Engineer at Stripe at Home",
    "Jobs | Acme",
    "",
  ])("leaves %j blank rather than guess", (title) => expect(fromTitle(title)).toEqual({ company: "", role: "" }));
  it("with neither, company and role are blank", () => {
    expect(extractJob({ url: "https://x.example/", title: "Open roles", mainText: "Some text" })).toMatchObject({ company: "", role: "" });
  });
});

describe("extract: job description (spec 3)", () => {
  it("selected text becomes the description, as selected", () => {
    const f = extractJob({ selection: "  We build things.\n\nRequirements:\n- Go  ", mainText: "the whole page" });
    expect(f).toMatchObject({ description: "  We build things.\n\nRequirements:\n- Go  ", descriptionSource: "selection", cut: false });
    expect(f.chars).toBe(f.description.length);
  });
  it("with no selection, the page text, up to 50,000 characters, and says when it was cut", () => {
    const short = extractJob({ selection: "   ", mainText: "  Page text  " });
    expect(short).toMatchObject({ description: "Page text", descriptionSource: "page", cut: false });
    const long = extractJob({ mainText: "a".repeat(MAX_DESCRIPTION + 1) });
    expect(long).toMatchObject({ chars: 50_000, cut: true });
    expect(extractJob({ mainText: "b".repeat(MAX_DESCRIPTION) }).cut).toBe(false);
  });
  it("text past the limit is reported as cut even when the cut lands on a space", () => {
    const f = extractJob({ mainText: `${"a".repeat(MAX_DESCRIPTION - 1)} more` });
    expect(f).toMatchObject({ cut: true, chars: MAX_DESCRIPTION - 1 });
  });
  it("with a selection, the page text isn't read", () => {
    const js = read("popup.js");
    const gather = js.slice(js.indexOf("function gatherPage()"), js.indexOf("function message("));
    expect(gather.indexOf("if (selection.trim()) return")).toBeGreaterThan(0);
    expect(gather.indexOf("if (selection.trim()) return")).toBeLessThan(gather.indexOf("innerText"));
  });
  it("never splits an emoji at the cut", () => {
    const f = extractJob({ mainText: `${"a".repeat(MAX_DESCRIPTION - 1)}\u{1F600}tail` });
    expect(f.cut).toBe(true);
    expect(f.description.endsWith("a")).toBe(true);
  });
  it("the popup shows the count and the cut note", () => {
    const js = read("popup.js");
    expect(js).toContain("was cut at");
    expect(js).toMatch(/characters\$\{/);
  });
});

describe("LinkedIn (spec 12)", () => {
  it.each(["https://www.linkedin.com/jobs/view/1", "https://linkedin.com/", "https://de.linkedin.com/jobs", "https://LINKEDIN.COM./x"])("%s is LinkedIn", (u) => expect(isLinkedIn(u)).toBe(true));
  it.each(["https://notlinkedin.com/", "https://linkedin.com.evil.example/", "garbage"])("%s is not", (u) => expect(isLinkedIn(u)).toBe(false));
  it("the popup disables saving and gives the manual-paste message before reading the page", () => {
    const js = read("popup.js");
    const init = js.slice(js.indexOf("async function init()"));
    const li = init.indexOf("if (isLinkedIn(url))");
    expect(li).toBeGreaterThan(0);
    const branch = init.slice(li, init.indexOf("}", init.indexOf("return;", li)) + 1);
    expect(branch).toMatch(/\.disabled = true/);
    expect(branch).toMatch(/Paste this job into TALOS by hand/);
    expect(li).toBeLessThan(init.indexOf("executeScript"));
  });
  it("only ordinary web pages are read", () => {
    expect(isReadablePage("chrome://extensions")).toBe(false);
    expect(isReadablePage("https://chromewebstore.google.com/x")).toBe(false);
    expect(isReadablePage("https://jobs.example.com/1")).toBe(true);
  });
});

// ---- Settings ------------------------------------------------------------------------------------
describe("extension settings", () => {
  it("defaults to production, allows https anywhere and http only on localhost", () => {
    expect(normalizeBase("")).toBe(DEFAULT_BASE);
    expect(DEFAULT_BASE).toBe("https://t4l0s.vercel.app");
    expect(normalizeBase("https://talos-staging.vercel.app/")).toBe("https://talos-staging.vercel.app");
    expect(normalizeBase("https://talos-staging2.vercel.app")).toBeNull();
    expect(normalizeBase("http://localhost:3000/settings")).toBe("http://localhost:3000");
    expect(normalizeBase("https://talos.example.com/")).toBeNull();
    expect(normalizeBase("https://talos-ap6p.vercel.app/x?y")).toBe("https://talos-ap6p.vercel.app");
    expect(normalizeBase("http://localhost:3001")).toBeNull();
    expect(normalizeBase("http://talos.example.com")).toBeNull();
    expect(normalizeBase("https://user:pw@talos.example.com")).toBeNull();
    expect(normalizeBase("javascript:alert(1)")).toBeNull();
  });
  it("accepts only tokens shaped like create_extension_token's", () => {
    expect(validToken(`talos_ext_${"0f".repeat(32)}`)).toBe(true);
    expect(validToken("talos_ext_short")).toBe(false);
  });
});

// ---- Static checks ----------------------------------------------------------------------------------
describe("manifest and permissions (spec 6)", () => {
  const manifest = JSON.parse(read("manifest.json"));
  it("is Manifest V3 with activeTab, scripting and storage, plus downloads and notifications for the resume hand-off", () => {
    expect(manifest.manifest_version).toBe(3);
    expect([...manifest.permissions].sort()).toEqual(["activeTab", "downloads", "notifications", "scripting", "storage"]);
    expect(manifest.optional_permissions).toBeUndefined();
    expect(manifest.optional_host_permissions).toBeUndefined();
    expect(manifest.description.length).toBeLessThanOrEqual(132);
  });
  it("has no host permission beyond TALOS (production, its old address, staging, and localhost for development) and Overleaf", () => {
    expect(manifest.host_permissions).toEqual([
      "https://t4l0s.vercel.app/*", "https://talos-ap6p.vercel.app/*", "https://talos-staging.vercel.app/*", "http://localhost:3000/*", "https://*.overleaf.com/*", "https://*.overleafusercontent.com/*",
    ]);
  });
  it("its one background worker is background.js; no content scripts, nothing web-accessible, no remote code", () => {
    expect(manifest.background).toEqual({ service_worker: "background.js", type: "module" });
    for (const k of ["content_scripts", "web_accessible_resources"]) expect(manifest[k]).toBeUndefined();
    expect(manifest.content_security_policy.extension_pages).toMatch(/script-src 'self'/);
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".html"))) {
      for (const m of read(f).matchAll(/<(?:script|link)[^>]*(?:src|href)="([^"]+)"/g)) expect(m[1]).not.toMatch(/^(https?:)?\/\//);
    }
  });
});

describe("popup answers", () => {
  const popup = read("popup.js");
  it("follow-ups resend exactly what the first press sent, and the card is locked while a request runs", () => {
    expect(popup).toMatch(/update_existing_description: \{ id: data\.row\.id, description_version: data\.description_version \} \}, c\)/);
    expect(popup).toMatch(/confirm_replace_reminder: \{ id: data\.existing\.id, due_date: data\.existing\.due_date \?\? null \}, expected_to_apply_id: data\.to_apply_id \}, c\)/);
    expect(popup).toMatch(/"company", "role", "url", "location", "employmentType", "description", "reminder", "pickItem", "existingItem"\]\) \$\(id\)\.disabled = busy/);
  });
  it("Keep current reminder saves the job without touching the reminder", () => {
    expect(popup).toMatch(/label: "Keep current reminder", run: \(\) => save\(action, \{ expected_to_apply_id: data\.to_apply_id \}, \{ \.\.\.c, reminder_date: null \}\)/);
  });
  it("a save goes onto the picked to-apply item, and never quietly becomes a new job", () => {
    const c = popup.slice(popup.indexOf("function card()"), popup.indexOf("let openItems"));
    expect(c).toMatch(/to_apply_id: pickingExisting\(\) \? \$\("existingItem"\)\.value \|\| null : null/);
    expect(popup).toMatch(/if \(!shown && pickingExisting\(\) && !c\.to_apply_id\) \{\s*message\("Pick a to-apply item/);
  });

  it("Undo: only TALOS's own refusals say it wasn't undone; anything else says it's unknown", () => {
    const u = popup.slice(popup.indexOf("async function undo("), popup.indexOf("async function init()"));
    expect(u).toMatch(/\/\/ Anything else[^\n]*\n\s*return showResult\(UNDO_UNKNOWN/);
    expect(popup).toMatch(/const UNDO_UNKNOWN = "It isn't known whether this was undone/);
  });
  it("only TALOS's own JSON answers say nothing was saved; anything else says it's unknown", () => {
    const sw = popup.slice(popup.indexOf("switch (data.status)"), popup.indexOf("function savedWithUndo"));
    expect(sw).toMatch(/default:\s*\n\s*\/\/[^\n]*\n\s*return showResult\(UNKNOWN/);
    expect(popup).not.toMatch(/TALOS answered \$\{http\}\. Nothing was saved/);
  });
});

describe("privacy (spec 13, 14)", () => {
  const js = readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => [f, read(f)] as const);
  it("nothing in the extension logs (so no job text reaches a console)", () => {
    for (const [, src] of js) expect(src).not.toMatch(/console\./);
  });
  it("no analytics or third-party addresses", () => {
    for (const [f, src] of js) {
      const urls = [...src.matchAll(/https?:\/\/[^\s"'`)]+/g)].map((m) => m[0]).filter((u) => !ALLOWED_BASES.some((b) => u.startsWith(b)));
      expect(urls, f).toEqual([]);
    }
  });
  it("the popup's only network call is post(), used only by save, undo and the to-apply picker, which run only from button clicks", () => {
    const popup = read("popup.js");
    expect([...popup.matchAll(/\bfetch\(/g)]).toHaveLength(1);
    expect(popup.slice(popup.indexOf("async function post("), popup.indexOf("function showResult("))).toContain("fetch(");
    for (const [f, src] of js) if (f !== "popup.js" && f !== "background.js") expect(src, f).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
    // Apart from its definition, post( appears only inside save(), undo() and toggleExisting().
    const callers = [...popup.matchAll(/(?<!function )\bpost\(/g)].map((m) => {
      const before = popup.slice(0, m.index);
      return before.slice(before.lastIndexOf("\nasync function ") + 16).split("(")[0];
    });
    expect(new Set(callers)).toEqual(new Set(["save", "undo", "toggleExisting"]));
    // init() starts saves only from click listeners, never directly.
    const init = popup.slice(popup.indexOf("async function init()"));
    for (const m of init.matchAll(/\bsave\(/g)) expect(init.slice(Math.max(0, (m.index ?? 0) - 40), m.index)).toMatch(/addEventListener\("click", \(\) => $/);
    expect(init).not.toMatch(/\bundo\(|\bpost\(|\btoggleExisting\(/);
    // The to-apply list is read only when its button is clicked, never when the popup opens.
    expect([...popup.matchAll(/\btoggleExisting\b/g)].length).toBe(2);
    expect(init).toMatch(/\$\("pickItem"\)\.addEventListener\("click", toggleExisting\)/);
  });
  it("the background worker fetches only a PDF it checked, with the setting on, and TALOS", () => {
    const bg = read("background.js");
    const fetches = [...bg.matchAll(/\bfetch\(/g)].map((m) => {
      const before = bg.slice(0, m.index);
      return before.slice(before.lastIndexOf("\nasync function ") + 16).split("(")[0];
    });
    expect(fetches).toEqual(["fetchPdf", "post"]);
    expect(bg).not.toMatch(/XMLHttpRequest|sendBeacon|WebSocket/);
    // Off: nothing is looked up. fetchPdf is called once, with what resumeSource returned, after
    // the job check, and never for a download it couldn't read.
    const attach = bg.slice(bg.indexOf("async function attachFrom("), bg.indexOf("async function fetchPdf("));
    expect([...bg.matchAll(/(?<!function )\bfetchPdf\(/g)]).toHaveLength(1);
    expect(attach).toMatch(/const mode = resumeMode\(resumeWatch\);\n\s*if \(mode === "off"\) return;\n\s*const \[item\] = await chrome\.downloads\.search/);
    expect(attach).toMatch(/const source = resumeSource\(item, mode\);\n\s*if \(!source\) return;/);
    expect(attach.indexOf("liveTarget(")).toBeLessThan(attach.indexOf("fetchPdf(source)"));
    expect(attach.indexOf('source.kind === "unreadable"')).toBeLessThan(attach.indexOf("fetchPdf(source)"));
    // Cookies go to Overleaf only; other sites and TALOS calls get none.
    expect(bg.slice(bg.indexOf("async function fetchPdf("), bg.indexOf("async function post("))).toMatch(/credentials: source\.kind === "overleaf" \? "include" : "omit"/);
    expect(bg.slice(bg.indexOf("async function post("))).toMatch(/credentials: "omit"/);
  });
});
