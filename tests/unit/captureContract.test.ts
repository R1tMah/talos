// The capture contract (docs/recruiting/capture-contract.md), run across paths: the same tech and
// non-tech postings entered by hand, imported from a CSV and captured by the Chrome extension
// must reach the database as the same job, flag the same duplicates, and need no AI.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { addJobArgs } from "@/lib/addJobArgs";
import { applicationsImport } from "@/lib/applicationsImport";
import { DEFAULT_STATUS_ROWS } from "@/lib/applicationStatuses";
import type { DuplicateCandidate } from "@/lib/capture/DuplicateCandidate";
import { findCaptureDuplicates } from "@/lib/capture/findCaptureDuplicates";
import { linkCheck } from "@/lib/capture/linkCheck";
import { newOpportunityOf } from "@/lib/capture/newOpportunityOf";
import { normalizeCapture } from "@/lib/capture/normalizeCapture";
import { runCapture, runUndo, saveToApplyArgs, validateCapture } from "@/lib/extension/capture";
import { guessImportColumns } from "@/lib/guessImportColumns";
import { importRowArgs } from "@/lib/importRowArgs";
import { readImportText } from "@/lib/readImportText";
import { extractJob } from "../../extension/extract.js";

interface Posting {
  employer: string;
  role: string;
  url: string;
  description: string;
  location: string;
  employmentType: string;
  /** The JobPosting data the posting's page carries, as the extension reads it. */
  jsonLd: string;
}

const longText = (first: string) => `${first}\n${"Responsibilities and requirements are listed on the posting.\n".repeat(5)}`.trim();

const POSTINGS: Record<"tech" | "nonTech", Posting> = {
  tech: {
    employer: "Stripe",
    role: "Software Engineer, Payments",
    url: "https://stripe.com/jobs/listing/software-engineer-payments/6012345",
    description: longText("Build payment APIs used by millions of businesses."),
    location: "Seattle, WA, US",
    employmentType: "Full-time",
    jsonLd: "",
  },
  nonTech: {
    employer: "St. Mary's Medical Center",
    role: "Registered Nurse – Med/Surg (Nights)",
    url: "https://careers.stmarys.example.org/jobs/8841?src=board",
    description: longText("Provide compassionate care on a 32-bed medical-surgical unit."),
    location: "Denver, CO, US",
    employmentType: "Part-time",
    jsonLd: "",
  },
};
for (const p of Object.values(POSTINGS)) {
  const [locality, region, country] = p.location.split(", ");
  p.jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: p.role,
    hiringOrganization: { "@type": "Organization", name: p.employer.replace("'", "&#39;") },
    jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: locality, addressRegion: region, addressCountry: country } },
    employmentType: p.employmentType.toUpperCase().replace("-", "_"),
    description: p.description.split("\n").map((l) => `<p>${l}</p>`).join(""),
  });
}

/** The fields every path saves, read back from each path's own database call. */
type Saved = { company: string; position: string; url: string | null; description?: string; location?: string; employmentType?: string };

/** Typed into Add opportunity, with the untidy spacing a person types. */
function manual(p: Posting, over: Partial<Record<"employer" | "url", string>> = {}): Saved {
  const n = normalizeCapture(
    { employer: over.employer ?? `  ${p.employer} `, role: `${p.role} `, url: over.url ?? ` ${p.url}`, description: p.description, location: ` ${p.location}`, employmentType: p.employmentType },
    "manual",
  );
  if (!n.ok) throw new Error(n.error);
  const o = newOpportunityOf(n.capture, { applied: false, date: "2026-12-25", status: "Applied", notes: "" });
  const a = addJobArgs(o);
  return { company: a.p_company, position: a.p_position, url: a.p_url || null, description: a.p_jd, location: o.location, employmentType: o.employmentType };
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** One row of a spreadsheet export, through the import sheet's reading and checks. */
function csv(p: Posting, candidates: DuplicateCandidate[] = []) {
  const text = `Company,Job title,Date applied,Status,Link\n${[` ${p.employer}`, p.role, "12/25/2026", "", p.url].map(csvCell).join(",")}\n`;
  const table = readImportText(text);
  if (!("header" in table)) throw new Error(table.error);
  const preview = applicationsImport(table.rows, guessImportColumns(table.header), DEFAULT_STATUS_ROWS, candidates);
  if (preview.ok.length !== 1) throw new Error(preview.rows[0]?.error ?? "no row");
  const a = importRowArgs(preview.ok[0]);
  return { saved: { company: a.company, position: a.position, url: a.link } as Saved, row: preview.ok[0] };
}

/** What the popup sends for a page: extract.js's preview, as card() posts it. */
function extensionBody(p: Posting | null, url: string) {
  const f = extractJob({ url, title: "Careers", jsonLd: p ? [p.jsonLd] : [], mainText: "Menu Jobs Sign in" });
  return { action: "to_apply", company: f.company, role: f.role, url: f.url, job_description: f.description, location: f.location, employment_type: f.employmentType, reminder_date: null, to_apply_id: null };
}

function extension(p: Posting): Saved {
  const v = validateCapture(extensionBody(p, p.url));
  if (!v.ok) throw new Error(v.error);
  const a = saveToApplyArgs(v.input);
  return { company: a.p_company, position: a.p_position, url: a.p_url || null, description: a.p_jd, location: v.input.location, employmentType: v.input.employment_type };
}

/** The extension server's database, faked: the live rows it reads, and every call it makes. */
function fakeDb(rows: DuplicateCandidate[] = [], answers: Record<string, unknown> = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const inserts: Record<string, unknown>[] = [];
  const db = {
    rpc: async (fn: string, args: Record<string, unknown>) => (calls.push({ fn, args }), { data: answers[fn] ?? null, error: null }),
    from: (t: string) => {
      if (t === "extension_capture_actions") return { insert: async (row: Record<string, unknown>) => (inserts.push(row), { error: null }) };
      const kind = t === "applications" ? "application" : "reminder";
      let ids: string[] | null = null;
      const q = {
        select: () => q, is: () => q, order: () => q, limit: () => q, gt: () => q,
        in: (_c: string, v: string[]) => ((ids = v), q),
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve(ok({
            data: rows.filter((r) => r.kind === kind && (!ids || ids.includes(r.id)))
              .map((r) => ({ id: r.id, company: r.company, position: r.position, posting_url: r.link, application_id: null, job_description: null })),
            error: null,
          })),
      };
      return q;
    },
  };
  return { db, calls, inserts };
}

const ACTION = "11111111-1111-4111-8111-111111111111";
const savedAnswer = (p: Posting) => ({ status: "saved", action_id: ACTION, row: { kind: "to_apply", id: "t1", company: p.employer, position: p.role }, reminder_set: false });

describe("capture contract: one saved shape from every path", () => {
  it.each(Object.entries(POSTINGS))("%s posting: manual, CSV and extension save the same job", (_name, p) => {
    const m = manual(p), c = csv(p).saved, e = extension(p);
    const core = { company: p.employer, position: p.role, url: p.url };
    expect({ company: m.company, position: m.position, url: m.url }).toEqual(core);
    expect(c).toEqual(core);
    expect({ company: e.company, position: e.position, url: e.url }).toEqual(core);
    // The fields only the sheet and the extension carry agree too.
    expect({ description: e.description, location: e.location, employmentType: e.employmentType })
      .toEqual({ description: m.description, location: m.location, employmentType: m.employmentType });
    expect(m).toMatchObject({ description: p.description, location: p.location, employmentType: p.employmentType });
  });

  it("a link pasted without https:// is the same link on every path that takes one", () => {
    const p = POSTINGS.nonTech;
    const bare = p.url.replace("https://", "");
    expect(manual(p, { url: bare }).url).toBe(p.url);
    expect(csv({ ...p, url: bare }).saved.url).toBe(p.url);
    const v = validateCapture({ ...extensionBody(p, p.url), url: bare });
    expect(v.ok && v.input.url).toBe(p.url);
  });

  it("the extension server writes the non-tech capture as normalized: the job, then its location and type under the same Undo", async () => {
    const p = POSTINGS.nonTech;
    const v = validateCapture(extensionBody(p, p.url));
    if (!v.ok) throw new Error(v.error);
    const f = fakeDb([], { extension_save_to_apply: savedAnswer(p), set_opportunity_details: { status: "saved", action_id: "d1" } });
    const out = await runCapture(f.db as never, v.input);
    expect(out.body).toMatchObject({ status: "saved", details: "saved", row: { company: p.employer, role: p.role } });
    expect(f.calls.map((c) => c.fn)).toEqual(["extension_save_to_apply", "set_opportunity_details"]);
    expect(f.calls[0].args).toMatchObject({ p_company: p.employer, p_position: p.role, p_url: p.url, p_jd: p.description, p_tool: "extension" });
    expect(f.calls[1].args).toEqual({ p_record_id: "t1", p_location: p.location, p_employment_type: p.employmentType, p_tool: "extension" });
    expect(f.inserts).toEqual([{ action_id: "d1", capture_action_id: ACTION }]);
  });
});

describe("capture contract: unsupported postings and canceled captures", () => {
  it("an unsupported page prefills only its link; nothing saves until employer and role are filled in", async () => {
    const body = extensionBody(null, "https://intranet.example/openings?id=7");
    expect(body).toMatchObject({ company: "", role: "", url: "https://intranet.example/openings?id=7", location: "", employment_type: "" });
    expect(validateCapture(body)).toEqual({ ok: false, error: "Organization is required." });
    expect(normalizeCapture({ url: body.url }, "manual")).toMatchObject({ ok: false, field: "employer" });
    const filled = validateCapture({ ...body, company: "Corner Market", role: "Cashier" });
    expect(filled.ok && [filled.input.company, filled.input.role, filled.input.url]).toEqual(["Corner Market", "Cashier", "https://intranet.example/openings?id=7"]);
  });

  it("a capture stopped at a duplicate question writes nothing", async () => {
    const p = POSTINGS.tech;
    const v = validateCapture(extensionBody(p, p.url));
    if (!v.ok) throw new Error(v.error);
    const f = fakeDb([{ kind: "application", id: "a1", company: p.employer, position: p.role, link: null }]);
    expect((await runCapture(f.db as never, v.input)).body).toMatchObject({ status: "exists" });
    expect(f.calls).toEqual([]);
    expect(f.inserts).toEqual([]);
  });

  it("Undo right after a capture takes back the whole capture by its one action id", async () => {
    const f = fakeDb([], { extension_undo: { status: "done", undone: 2 } });
    expect((await runUndo(f.db as never, { action_id: ACTION })).body).toEqual({ status: "undone" });
    expect(f.calls).toEqual([{ fn: "extension_undo", args: { p_action_id: ACTION } }]);
  });
});

describe("capture contract: duplicates are flagged the same way on every path", () => {
  const p = POSTINGS.nonTech;
  const exact: DuplicateCandidate = { kind: "reminder", id: "r-exact", company: "St Marys", position: "RN", link: "http://www.careers.stmarys.example.org/jobs/8841/?src=board" };
  const possible: DuplicateCandidate = { kind: "application", id: "a-possible", company: "st. mary's  medical center", position: "REGISTERED NURSE – MED/SURG (NIGHTS)", link: null };

  it.each([
    ["exact (same link)", [exact], "r-exact", "exact"],
    ["possible (same employer and role)", [possible], "a-possible", "possible"],
    ["exact before possible", [possible, exact], "r-exact", "exact"],
  ] as const)("%s", async (_name, rows, id, strength) => {
    const n = normalizeCapture({ employer: p.employer, role: p.role, url: p.url }, "manual");
    if (!n.ok) throw new Error(n.error);
    const sheet = findCaptureDuplicates(n.capture, [...rows])[0];
    expect([sheet.id, sheet.strength]).toEqual([id, strength]);

    const row = csv(p, [...rows]).row;
    expect(row.duplicate && [row.duplicate.id, row.duplicate.strength]).toEqual([id, strength]);

    const v = validateCapture(extensionBody(p, p.url));
    if (!v.ok) throw new Error(v.error);
    const f = fakeDb([...rows]);
    expect((await runCapture(f.db as never, v.input)).body).toMatchObject({ status: "exists", match: strength, row: { id } });
    expect(f.calls).toEqual([]);
  });

  it("a possible match is never merged: CSV still imports the row, flagged, and the sheet can save anyway", () => {
    const { row } = csv(p, [{ ...possible, kind: "reminder" }]);
    expect(row).toMatchObject({ error: null, existing: false, duplicate: { strength: "possible" } });
  });

  it("nothing matches a different posting at the same employer", () => {
    expect(findCaptureDuplicates({ employer: p.employer, role: "Unit Clerk", url: "https://careers.stmarys.example.org/jobs/9000" }, [exact, possible])).toEqual([]);
  });
});

describe("capture contract: a link on its own (Add opportunity, before employer and role)", () => {
  const p = POSTINGS.nonTech;
  const exact: DuplicateCandidate = { kind: "application", id: "a-link", company: "St Marys", position: "RN", link: "http://www.careers.stmarys.example.org/jobs/8841/?src=board" };
  const sameName: DuplicateCandidate = { kind: "reminder", id: "r-name", company: p.employer, position: p.role, link: null };

  it("a bare link shows the address it will be saved as, which every path saves the same", () => {
    const bare = p.url.replace("https://", "");
    expect(linkCheck(`  ${bare} `, [])).toEqual({ state: "ok", url: p.url, changed: true, matches: [] });
    expect(linkCheck(p.url, [])).toMatchObject({ url: p.url, changed: false });
    expect(manual(p, { url: bare }).url).toBe(p.url);
  });

  it("flags the same link the way the save does, and only by link: no employer or role typed yet", () => {
    const c = linkCheck(p.url, [sameName, exact]);
    expect(c.state === "ok" && c.matches.map((m) => [m.id, m.strength])).toEqual([["a-link", "exact"]]);
    const n = normalizeCapture({ employer: p.employer, role: p.role, url: p.url }, "manual");
    if (!n.ok) throw new Error(n.error);
    expect(findCaptureDuplicates(n.capture, [exact])[0]).toMatchObject({ id: "a-link", strength: "exact" });
  });

  it("refuses what isn't a web address, and says nothing for a blank link or unread candidates", () => {
    expect(linkCheck("mailto:jobs@example.org", [exact])).toEqual({ state: "invalid", error: "The link must be a web address (https://…)." });
    expect(linkCheck("   ", [exact])).toEqual({ state: "empty" });
    expect(linkCheck(p.url, null)).toMatchObject({ state: "ok", matches: [] });
  });
});

describe("capture contract: the extension's existing requests", () => {
  // Exactly what popup.js 0.3.1 sends: no location or employment type.
  const old = { action: "to_apply", company: "Stripe", role: "Software Engineer", url: "https://stripe.com/jobs/1", job_description: "Build things.", reminder_date: null, to_apply_id: null };

  it("a 0.3.1 save is accepted and answered with the keys it knows, and no details write", async () => {
    const v = validateCapture(old);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const f = fakeDb([], { extension_save_to_apply: savedAnswer(POSTINGS.tech) });
    const out = await runCapture(f.db as never, v.input);
    expect(Object.keys(out.body).sort()).toEqual(["action_id", "reminder", "row", "status"]);
    expect(out.body).toMatchObject({ status: "saved", action_id: ACTION, reminder: "none", row: { kind: "to_apply", id: "t1" } });
    expect(f.calls.map((c) => c.fn)).toEqual(["extension_save_to_apply"]);
  });

  it("a 0.3.1 duplicate answer keeps every key it read; the match kind is an addition", async () => {
    const v = validateCapture(old);
    if (!v.ok) throw new Error(v.error);
    const out = await runCapture(fakeDb([{ kind: "application", id: "a1", company: "Stripe", position: "Software Engineer", link: null }]).db as never, v.input);
    expect(out.body).toEqual({
      status: "exists", row: { kind: "application", id: "a1", company: "Stripe", role: "Software Engineer" },
      has_description: false, description_version: "d41d8cd98f00b204e9800998ecf8427e", match: "possible",
    });
  });
});

// ---- No AI ----------------------------------------------------------------------------------
const ROOT = resolve(__dirname, "../..");
const resolveImport = (from: string, spec: string): string | null => {
  const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, join(base, "index.ts")]) if (existsSync(c) && /\.(ts|tsx|js)$/.test(c)) return c;
  return null;
};

/** Every file and package an entry reaches through static and dynamic imports (type-only imports skipped). */
function reach(entry: string) {
  const files = new Set<string>(), packages = new Set<string>();
  const todo = [join(ROOT, entry)];
  while (todo.length) {
    const f = todo.pop()!;
    if (files.has(f)) continue;
    files.add(f);
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?[^"';]*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s+["']([^"']+)["']/g)) {
      if (m[1]) continue;
      const spec = m[2] ?? m[3] ?? m[4];
      const next = resolveImport(f, spec);
      if (next) todo.push(next);
      else if (!spec.startsWith(".") && !spec.startsWith("@/")) packages.add(spec);
    }
  }
  return { files: [...files].map((f) => f.slice(ROOT.length + 1)), packages: [...packages] };
}

describe("capture contract: no AI needed except for Chat", () => {
  const AI = (r: ReturnType<typeof reach>) => [
    ...r.files.filter((f) => f.startsWith("lib/claude/") || f.startsWith("lib/agent/")),
    ...r.packages.filter((p) => p.startsWith("@anthropic-ai/")),
  ];
  it.each([
    "components/NewJobSheet.tsx",
    "components/ApplicationsImport.tsx",
    "app/api/extension/capture/route.ts",
    "app/api/extension/to-apply/route.ts",
    "app/api/extension/undo/route.ts",
    "app/api/extension/resume/route.ts",
    "app/api/extension-package/route.ts",
    "app/settings/extension/page.tsx",
    "extension/popup.js",
    "extension/background.js",
  ])("%s reaches no model call", (entry) => {
    const r = reach(entry);
    expect(r.files.length).toBeGreaterThan(1);
    expect(AI(r)).toEqual([]);
  });
  it("the walk does find a model call where there is one (Chat)", () => {
    expect(AI(reach("app/api/chat/route.ts")).length).toBeGreaterThan(0);
  });
});
