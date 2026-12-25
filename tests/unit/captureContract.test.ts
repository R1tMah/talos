// The capture contract (docs/recruiting/capture-contract.md), run across paths: the same tech and
// non-tech postings entered by hand, imported from a CSV and captured by the Chrome extension
// must reach the database as the same job, flag the same duplicates, and need no AI.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

// The inbox's one model call, caught so the test can read exactly what it would send.
const claude = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[] }));
vi.mock("@/lib/claude/callClaude", () => ({
  callClaude: async (_db: unknown, _timeout: number, call: (c: unknown) => Promise<unknown>) =>
    call({ messages: { create: async (req: Record<string, unknown>) => (claude.sent.push(req), { stop_reason: "tool_use", content: [] }) } }),
}));
import { addJobArgs } from "@/lib/addJobArgs";
import { applicationsImport } from "@/lib/applicationsImport";
import { DEFAULT_STATUS_ROWS } from "@/lib/applicationStatuses";
import type { DuplicateCandidate } from "@/lib/capture/DuplicateCandidate";
import { findCaptureDuplicates } from "@/lib/capture/findCaptureDuplicates";
import { linkCheck } from "@/lib/capture/linkCheck";
import { newOpportunityOf } from "@/lib/capture/newOpportunityOf";
import { documentRefLink } from "@/lib/capture/documentRefLink";
import { normalizeCapture } from "@/lib/capture/normalizeCapture";
import type { AttachJob } from "@/lib/documents/AttachJob";
import { linkVersionToJobs } from "@/lib/documents/linkVersionToJobs";
import type { DocumentWrite } from "@/lib/documents/parseDocumentWrite";
import { runResumeAttach, resumeTarget } from "@/lib/extension/resume";
import { resumeEndpoint } from "../../extension/resumeWatch.js";
import { runCapture, runUndo, saveToApplyArgs, validateCapture } from "@/lib/extension/capture";
import { guessImportColumns } from "@/lib/guessImportColumns";
import { importRowArgs } from "@/lib/importRowArgs";
import { readImportText } from "@/lib/readImportText";
import { extractJob } from "../../extension/extract.js";
import { classify } from "@/lib/agent/inbox";
import { TOOLS } from "@/lib/agent/tools";
import { recruitingTools } from "@/lib/connector/recruiting";
import type { ToolOutcome } from "@/lib/connector/types";
import { inboxDuplicateText } from "@/lib/inboxDuplicateText";
import { inboxEdit } from "@/lib/inboxEdit";
import { confirming } from "../helpers/confirm";
import { ctxFor, fakeDb as agentDb } from "../helpers/fakeDb";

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

describe("capture contract: document references (9G-05)", () => {
  const VERSION = "5e5e5e5e-1111-4222-8333-444455556666";
  const raw = { employer: "City Hospital", role: "Registered Nurse" };

  it("no path that doesn't offer one carries a reference; a library version is kept, checked by shape only", () => {
    for (const src of ["manual", "csv", "extension", "chat", "mcp", "inbox"] as const) {
      const n = normalizeCapture(raw, src);
      expect(n.ok && n.capture.documentRef).toBeNull();
    }
    const n = normalizeCapture({ ...raw, documentRef: { kind: "document_version", id: VERSION.toUpperCase() } }, "manual");
    expect(n.ok && n.capture.documentRef).toEqual({ kind: "document_version", id: VERSION });
  });

  it("anything else is refused before a save, never dropped", () => {
    for (const documentRef of [{ kind: "library_document", id: VERSION }, { kind: "resume_pdf", id: VERSION }, { kind: "document_version", id: "../x" }, { kind: "document_version" }, VERSION, 7]) {
      expect(normalizeCapture({ ...raw, documentRef }, "manual"), JSON.stringify(documentRef)).toMatchObject({ ok: false, field: "documentRef" });
    }
  });

  it("a reference links to the job's record as submitted once applied, intended while saved, unless chosen", () => {
    const ref = { kind: "document_version" as const, id: VERSION };
    expect(documentRefLink(ref, { kind: "application", id: "a1" })).toEqual({ recordId: "a1", versionId: VERSION, use: "submitted" });
    expect(documentRefLink(ref, { kind: "reminder", id: "t1" })).toEqual({ recordId: "t1", versionId: VERSION, use: "intended" });
    expect(documentRefLink(ref, { kind: "application", id: "a1" }, "intended").use).toBe("intended");
  });

  const job = (id: string, kind: AttachJob["kind"]): AttachJob => ({
    opportunityId: `o-${id}`, recordId: id, kind, organization: "Org", role: id, stage: null, capturedOn: null, linkedHere: false, alsoHas: [],
  });
  const saved = (n: number): DocumentWrite => ({ status: "saved", row: null, documentId: null, versionId: VERSION, actionId: `act-${n}`, actionIds: [`act-${n}`] });

  it("one version to several jobs: one link each, in order, each with its own use; failures come back to retry", async () => {
    const calls: unknown[] = [];
    const out = await linkVersionToJobs(VERSION, [job("a1", "application"), job("t1", "reminder"), job("t2", "reminder")], async (recordId, versionId, use) => {
      calls.push([recordId, versionId, use]);
      return recordId === "t1" ? { status: "not_found" } : saved(calls.length);
    });
    expect(calls).toEqual([["a1", VERSION, "submitted"], ["t1", VERSION, "intended"], ["t2", VERSION, "intended"]]);
    expect(out.saved.map((w) => w.actionId)).toEqual(["act-1", "act-3"]);
    expect(out.failed.map((j) => j.recordId)).toEqual(["t1"]);
  });

  it("the extension's resume request is the same from 0.3.1, 0.4.0 and 0.4.2, and answered with the same keys", async () => {
    const T = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
    const url = resumeEndpoint("https://t4l0s.vercel.app", { kind: "to_apply", id: T });
    // What 0.3.1 and 0.4.0's background.js build, character for character.
    expect(url).toBe(`https://t4l0s.vercel.app/api/extension/resume?kind=to_apply&id=${T}`);
    const db = {
      from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { application_id: null, deleted_at: null }, error: null }) }; return q; },
      storage: { from: () => ({ upload: async () => ({ data: {}, error: null }) }) },
      rpc: async () => ({ data: { status: "saved", action_id: "act-1", row: { pdf_name: "resume.pdf" } }, error: null }),
    };
    const out = await runResumeAttach(db as never, "u1", resumeTarget(url), new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]));
    expect(out).toEqual({ http: 200, body: { status: "saved", action_id: "act-1", pdf_name: "resume.pdf" } });
    // 0.4.2 posts every resume, Overleaf or not, through that same address as raw PDF bytes.
    const bg = readFileSync(join(ROOT, "extension/background.js"), "utf8");
    expect(bg).toMatch(/post\(s, resumeEndpoint\(s\.base, target\), "application\/pdf", pdf\)/);
  });
});

// ---- Chat, MCP and the inbox (9G-04) --------------------------------------------------------

type Tables = Record<string, Record<string, unknown>[]>;
const mcpAdd = recruitingTools.find((t) => t.name === "add_application")!;
const NOW = new Date("2026-12-25T17:00:00Z");
const dbWith = (tables: Tables = {}) => agentDb({ tables: { settings: [{ id: 1, timezone: "America/New_York" }], ...tables } });

/** Said in Chat with the untidy spacing a person types, through the card's check and commit. */
async function chat(p: Posting, tables: Tables = {}) {
  const f = dbWith(tables);
  const check = await TOOLS.add_application.check!(
    { company: `  ${p.employer} `, position: `${p.role} `, applied_days_ago: 0, status: null, confidence: 0.95 },
    ctxFor(`applied to ${p.employer} for ${p.role}`, f.db, { today: "2026-12-25" }),
  );
  return { f, check };
}
async function chatSaved(p: Posting): Promise<Saved> {
  const { f, check } = await chat(p);
  if (check.status !== "ready") throw new Error(check.status);
  expect(check.warnings).toEqual([]);
  await TOOLS.add_application.commit(check.resolved, f.db);
  const w = f.writes().find((x) => x.fn === "save_application")!;
  return { company: String(w.args.p_company), position: String(w.args.p_position), url: null };
}

/** Told to the MCP connector by the user's own Claude, confirmed as the tool asks. */
async function mcp(p: Posting, tables: Tables = {}, confirm = true): Promise<{ f: ReturnType<typeof dbWith>; out: ToolOutcome }> {
  const f = dbWith(tables);
  const input = { company: ` ${p.employer}`, position: `${p.role} `, source_text: `I applied to ${p.employer} for ${p.role} today` };
  const call = (i: Record<string, unknown>) => mcpAdd.run(f.db as never, i, { now: NOW });
  return { f, out: confirm ? await confirming(call, input) : await call(input) };
}
async function mcpSaved(p: Posting): Promise<Saved> {
  const { f, out } = await mcp(p);
  expect(out.status).toBe("saved");
  const w = f.writes().find((x) => x.fn === "save_application")!;
  return { company: String(w.args.p_company), position: String(w.args.p_position), url: null };
}

/** An inbox update the user edited before tapping Yes: what Edit writes to the pending row. */
function inboxSaved(p: Posting): Saved {
  const e = inboxEdit({ application_id: null }, { kind: "confirmation", company: ` ${p.employer} `, role: `${p.role}  ` });
  if (!e.ok) throw new Error(e.error);
  return { company: e.patch.company!, position: e.patch.role!, url: null };
}

describe("capture contract: Chat, MCP and the inbox save the same job (9G-04)", () => {
  it.each(["tech", "nonTech"] as const)("the %s posting's employer and role arrive as manual entry saves them", async (k) => {
    const p = POSTINGS[k];
    const { company, position } = manual(p);
    for (const saved of [await chatSaved(p), await mcpSaved(p), inboxSaved(p)]) expect({ company: saved.company, position: saved.position }).toEqual({ company, position });
  });

  it.each(["tech", "nonTech"] as const)("a %s job told without its role: Chat and MCP both ask for it, assume no profession, and write nothing", async (k) => {
    const p = POSTINGS[k];
    const f = dbWith();
    const check = await TOOLS.add_application.check!({ company: p.employer, position: null, applied_days_ago: 0, status: null, confidence: 0.95 }, ctxFor(`applied to ${p.employer}`, f.db));
    expect(check).toMatchObject({ status: "missing", resolved: { position: null } });
    const g = dbWith();
    const out = await mcpAdd.run(g.db as never, { company: p.employer, source_text: `I applied to ${p.employer} today` }, { now: NOW });
    expect(out).toEqual({ status: "needs_input", question: `Which role did you apply for at ${p.employer}?` });
    expect([...f.writes(), ...g.writes()]).toEqual([]);
  });

  it("every path refuses what the normalizer refuses, in the same words, and writes nothing", async () => {
    const long: Posting = { ...POSTINGS.nonTech, employer: "H".repeat(301) };
    const words = "Organization must be 300 characters or fewer.";
    const c = await chat(long);
    expect(c.check).toEqual({ status: "invalid", detail: words });
    const m = await mcp(long);
    expect(m.out).toMatchObject({ status: "refused", code: "bad_input" });
    expect((m.out as { reason: string }).reason).toContain(words);
    expect(m.f.writes()).toEqual([]);
    expect(inboxEdit({ application_id: null }, { kind: "rejection", company: long.employer, role: "" })).toEqual({ ok: false, error: words });
    expect(inboxEdit({ application_id: null }, { kind: "rejection", company: "  ", role: "" })).toEqual({ ok: false, error: "Organization is required." });
  });

  it("an inbox update with no role keeps it blank (apply_inbox_update saves 'Unknown role'), and one for a tracked application edits only what happened", () => {
    expect(inboxEdit({ application_id: null }, { kind: "interview_invite", company: "Lincoln High", role: " " }))
      .toEqual({ ok: true, patch: { kind: "interview_invite", proposed_status: "Interview", company: "Lincoln High", role: null } });
    expect(inboxEdit({ application_id: "a1" }, { kind: "rejection", company: "ignored", role: "ignored" }))
      .toEqual({ ok: true, patch: { kind: "rejection", proposed_status: "Rejected" } });
  });
});

describe("capture contract: Chat, MCP and the inbox flag the same duplicate and never merge it (9G-04)", () => {
  // Typed long ago by hand, with other spacing and case: a possible match on every path.
  const existing = { id: "a1", company: "st. mary's medical center ", position: "Registered Nurse –  Med/Surg (Nights)", posting_url: null, applied_date: "2026-11-02", status: "Applied", deleted_at: null };
  const p = POSTINGS.nonTech;
  const candidates: DuplicateCandidate[] = [{ kind: "application", id: "a1", company: existing.company, position: existing.position, link: null }];

  it("the finder calls it possible; Chat warns, MCP asks, the inbox banner says so; nothing is written before the user's yes", async () => {
    expect(findCaptureDuplicates({ employer: p.employer, role: p.role, url: "" }, candidates).map((m) => [m.id, m.strength])).toEqual([["a1", "possible"]]);

    const c = await chat(p, { applications: [existing] });
    expect(c.check.status === "ready" && c.check.warnings).toEqual([`You may already have this one in Applications: ${existing.company} · ${existing.position}. Save another?`]);
    expect(c.f.writes()).toEqual([]);

    const m = await mcp(p, { applications: [existing] }, false);
    expect(m.out.status).toBe("needs_input");
    expect((m.out as { question: string }).question).toContain(`${existing.company} ${existing.position} is already in Applications`);
    expect(m.f.writes()).toEqual([]);

    const banner = inboxDuplicateText({ application_id: null, duplicates: findCaptureDuplicates({ employer: p.employer, role: p.role, url: "" }, candidates) });
    expect(banner).toBe(`May already be tracked: ${existing.company} · ${existing.position} (in Applications). Yes still adds a new application.`);
  });

  it("the user's yes saves a second job beside the first: never merged, never overwritten", async () => {
    const { f, check } = await chat(p, { applications: [existing] });
    if (check.status !== "ready") throw new Error(check.status);
    await TOOLS.add_application.commit(check.resolved, f.db);
    expect(f.writes().map((w) => w.fn)).toEqual(["save_application"]);

    const m = await mcp(p, { applications: [existing] });
    expect(m.out.status).toBe("saved");
    expect(m.f.writes().map((w) => w.fn)).toEqual(["save_application"]);
    expect((m.out as { receipt: Record<string, unknown> }).receipt.possible_duplicate_of).toEqual(["a1"]);
  });

  it("a failed duplicate read never saves silently: Chat asks, MCP refuses to guess, the banner says it couldn't check", async () => {
    const broken = (f: ReturnType<typeof dbWith>) => {
      const from = f.db.from.bind(f.db);
      (f.db as unknown as { from: (t: string) => unknown }).from = (t: string) =>
        t === "applications" ? { select: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: "down" } }) }) }) }) } : from(t as never);
      return f;
    };
    const f = broken(dbWith());
    const check = await TOOLS.add_application.check!({ company: p.employer, position: p.role, applied_days_ago: 0, status: null, confidence: 0.95 }, ctxFor("applied", f.db));
    expect(check.status === "ready" && check.warnings).toEqual(["Couldn't check Applications for a duplicate. Save anyway?"]);
    const g = broken(dbWith());
    await expect(confirming((i) => mcpAdd.run(g.db as never, i, { now: NOW }), { company: p.employer, position: p.role, source_text: `applied to ${p.employer} for ${p.role}` })).rejects.toThrow();
    expect(g.writes()).toEqual([]);
    expect(inboxDuplicateText({ application_id: null, duplicates: null })).toBe("Couldn't check Applications and your to-apply list for a duplicate.");
  });
});

// ---- Journals and Season writing never reach these prompts (9G-06) --------------------------

describe("capture contract: no journal or Season content reaches the inbox or Chat's capture (9G-06)", () => {
  const PRIVATE = /journal|season|notes|eod|overview|period|letter/i;
  const privateFiles = (entry: string) => reach(entry).files.filter((f) => PRIVATE.test(f));

  it.each(["lib/scanInbox.ts", "app/api/inbox/scan/route.ts", "lib/agent/inbox.ts", "components/InboxBanner.tsx", "lib/readInbox.ts"])(
    "%s reaches no journal, Season or notes code",
    (entry) => {
      expect(reach(entry).files.length).toBeGreaterThan(1);
      expect(privateFiles(entry)).toEqual([]);
    },
  );

  it("the walk does find journal code where it is imported (Chat's runner)", () => {
    expect(privateFiles("lib/agent/run.ts").length).toBeGreaterThan(0);
  });

  it("the inbox sends the model the email and nothing else, and reads no table to build it", async () => {
    claude.sent.length = 0;
    const noReads = { from: (t: string) => { throw new Error(`read ${t}`); }, rpc: () => { throw new Error("rpc"); } };
    const mail = { id: "m1", from: "HR <hr@stmarys.example.org>", subject: "Interview: Registered Nurse", text: "We'd like to schedule an interview.", date: new Date(NOW) };
    await classify(noReads as never, mail as never);
    expect(claude.sent).toHaveLength(1);
    const req = claude.sent[0] as { messages: { role: string; content: string }[]; system: string };
    expect(req.messages).toEqual([{ role: "user", content: `<email>\nFrom: ${mail.from}\nSubject: ${mail.subject}\n\n${mail.text}\n</email>` }]);
    expect(req.system).not.toMatch(PRIVATE);
  });

  it("Chat's application cards read only recruiting tables, whatever else the user has", async () => {
    const read = new Set<string>();
    const f = dbWith({ notes: [{ id: "n1", body: "private journal text" }], seasons: [{ id: "s1", body: "season text" }] });
    const from = f.db.from.bind(f.db);
    (f.db as unknown as { from: (t: string) => unknown }).from = (t: string) => (read.add(t), from(t as never));
    const ctx = ctxFor("applied to Lincoln High for Math Teacher", f.db);
    for (const [name, input] of [
      ["add_application", { company: "Lincoln High", position: "Math Teacher", applied_days_ago: 0, status: null, confidence: 0.95 }],
      ["plan_application", { company: "Lincoln High", position: "Math Teacher", confidence: 0.95 }],
    ] as const) {
      const check = await TOOLS[name].check!(input, ctx);
      if (check.status === "ready") await TOOLS[name].commit(check.resolved, f.db);
    }
    const RECRUITING = ["application_reminders", "application_statuses", "applications", "open_application_reminders"];
    expect(read.size).toBeGreaterThan(0);
    expect([...read].filter((t) => !RECRUITING.includes(t))).toEqual([]);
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
