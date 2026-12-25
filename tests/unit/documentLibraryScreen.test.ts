// The Documents screens' rules (components/documents/**): how the library is grouped, what a
// version and a document row say, which actions a version offers, "Used for" lines, legacy
// files, pickers, and that Documents lives in the Resume card.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { attachJobRows } from "@/lib/documents/attachJobRows";
import { attachJobsFrom } from "@/lib/documents/attachJobsFrom";
import { documentChoices } from "@/lib/documents/documentChoices";
import { documentNameFromFile } from "@/lib/documents/documentNameFromFile";
import { documentSummary } from "@/lib/documents/documentSummary";
import { groupLibrary } from "@/lib/documents/groupLibrary";
import type { JobName } from "@/lib/documents/JobName";
import { legacyCopyDefaults } from "@/lib/documents/legacyCopyDefaults";
import { legacyFileJob } from "@/lib/documents/legacyFileJob";
import type { DocumentVersion, LibraryDocument, OpportunityDocument } from "@/lib/documents/LibraryDocument";
import { usedForJobs } from "@/lib/documents/usedForJobs";
import { versionActions } from "@/lib/documents/versionActions";
import { versionMeta } from "@/lib/documents/versionMeta";
import { versionTitle } from "@/lib/documents/versionTitle";
import { GROUPABLE_CARDS } from "@/lib/groupableCards";
import { SEEDS } from "@/lib/SEEDS";

const ROOT = new URL("../../", import.meta.url).pathname;
// Noon UTC, so the day shown is the same in any test machine's time zone.
const NOON = "2026-12-03T12:00:00Z";

const ver = (o: Partial<DocumentVersion> = {}): DocumentVersion => ({
  id: "v1", documentId: "d1", format: "file", source: "upload", label: null, path: "u/d1/f1", fileName: "Resume.pdf",
  fileType: "application/pdf", bytes: 120 * 1024, url: null, duplicatedFromId: null, copiedFrom: null, archived: false, created: NOON, ...o,
});
const doc = (o: Partial<LibraryDocument> = {}): LibraryDocument => ({
  id: "d1", kind: "resume", name: "General resume", workingCopy: null, versions: [], archived: false, created: NOON, updated: NOON, ...o,
});
const link = (o: Partial<OpportunityDocument> = {}): OpportunityDocument => ({
  id: "l1", opportunityId: "o1", versionId: "v1", documentId: "d1", use: "intended", submittedAt: null, documentName: "General resume",
  documentKind: "resume", versionLabel: null, format: "file", path: "u/d1/f1", fileName: "Resume.pdf", fileType: "application/pdf",
  bytes: 1, url: null, linked: "2026-12-01T00:00:00Z", ...o,
});

describe("groupLibrary", () => {
  it("groups by kind in the picker's order, leaves empty kinds out, keeps each group's order, and sets archived apart", () => {
    const docs = [
      doc({ id: "a", kind: "cover_letter" }),
      doc({ id: "b", kind: "resume" }),
      doc({ id: "c", kind: "resume", archived: true }),
      doc({ id: "d", kind: "other" }),
      doc({ id: "e", kind: "resume" }),
    ];
    const g = groupLibrary(docs);
    expect(g.groups.map((x) => [x.label, x.documents.map((d) => d.id)])).toEqual([
      ["Resume", ["b", "e"]],
      ["Cover letter", ["a"]],
      ["Other", ["d"]],
    ]);
    expect(g.archived.map((d) => d.id)).toEqual(["c"]);
  });

  it("an empty library has no groups", () => {
    expect(groupLibrary([])).toEqual({ groups: [], archived: [] });
  });
});

describe("what a version says", () => {
  it("title: the label, else the file name, else the link's site", () => {
    expect(versionTitle(ver({ label: "Fall 2026" }))).toBe("Fall 2026");
    expect(versionTitle(ver({ label: "  " }))).toBe("Resume.pdf");
    expect(versionTitle(ver({ format: "link", fileName: null, url: "https://www.example.com/me" }))).toBe("example.com");
    expect(versionTitle(ver({ fileName: null }))).toBe("Untitled");
  });

  it("meta: type, size and date; the file name too when a label is the title", () => {
    expect(versionMeta(ver())).toBe("PDF · 120 KB · Dec 3, 2026");
    expect(versionMeta(ver({ label: "Fall 2026" }))).toBe("Resume.pdf · PDF · 120 KB · Dec 3, 2026");
    expect(versionMeta(ver({ format: "link", url: "https://portfolio.example.com", fileName: null, fileType: null, bytes: null }))).toBe("Link · portfolio.example.com · Dec 3, 2026");
    expect(versionMeta(ver({ fileType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: null }))).toBe("Word · Dec 3, 2026");
  });
});

describe("documentSummary", () => {
  it("names the working copy with its type and date, and counts versions", () => {
    const w = ver({ label: "v3 – nursing" });
    expect(documentSummary(doc({ workingCopy: w, versions: [w, ver({ id: "v0" })] }))).toBe("v3 – nursing · PDF · Dec 3, 2026 · 2 versions");
    expect(documentSummary(doc({ workingCopy: w, versions: [w] }))).toBe("v3 – nursing · PDF · Dec 3, 2026 · 1 version");
  });

  it("says when there is no working copy, or nothing at all", () => {
    expect(documentSummary(doc({ versions: [ver()] }))).toBe("No working copy · 1 version");
    expect(documentSummary(doc())).toBe("No versions");
  });
});

describe("versionActions", () => {
  const w = ver({ id: "w" });
  it("the working copy can't be made it again; another live version can", () => {
    expect(versionActions(doc({ workingCopy: w }), w)).toEqual(["open", "download", "use-for-jobs", "label", "duplicate", "archive", "remove"]);
    expect(versionActions(doc({ workingCopy: w }), ver({ id: "x" }))).toContain("make-working");
    expect(versionActions(doc(), ver({ id: "x" }))).toContain("make-working");
  });

  it("an archived version offers Unarchive, not Make working copy", () => {
    const a = versionActions(doc({ workingCopy: w }), ver({ id: "x", archived: true }));
    expect(a).not.toContain("make-working");
    expect(a).not.toContain("archive");
    expect(a).toContain("unarchive");
    // Like the job page's picker, which doesn't offer archived versions.
    expect(a).not.toContain("use-for-jobs");
  });

  it("only a file downloads", () => {
    expect(versionActions(doc(), ver({ format: "link", url: "https://x.example" }))).not.toContain("download");
  });
});

describe("Use for jobs: the jobs offered", () => {
  const job = (id: string, o: Partial<{ organization: string; role: string; stage: string; application_id: string | null; to_apply_id: string | null; captured_on: string }> = {}) => ({
    id, organization: "Acme", role: "Nurse", stage: "saved", application_id: null, to_apply_id: id, captured_on: "2026-12-01", ...o,
  });

  it("marks the version's own jobs, lists the kind's other documents, and links through the job's current record", () => {
    const rows = attachJobsFrom(
      [job("o1"), job("o2", { application_id: "a2", to_apply_id: "o2", stage: "applied" }), job("o3", { application_id: null, to_apply_id: null }), { ...job("o4"), id: null }],
      [
        { opportunity_id: "o1", version_id: "v1", document_name: "Resume" },
        { opportunity_id: "o2", version_id: "v9", document_name: "Old resume" },
        { opportunity_id: "o2", version_id: "v8", document_name: "Nursing resume" },
      ],
      "v1",
    );
    expect(rows.map((r) => [r.opportunityId, r.recordId, r.kind, r.linkedHere, r.alsoHas])).toEqual([
      ["o1", "o1", "reminder", true, []],
      // Applied since it was saved: linked through the application, recorded as an application.
      ["o2", "a2", "application", false, ["Old resume", "Nursing resume"]],
    ]);
  });

  it("searches organization and role without case or accents, newest saved first", () => {
    const rows = attachJobsFrom(
      [job("o1", { organization: "Hôpital Nord", captured_on: "2026-11-01" }), job("o2", { organization: "Corner Market", role: "Cashier", captured_on: "2026-12-02" }), job("o3", { organization: "Hopital Sud", captured_on: "2026-12-03" })],
      [],
      "v1",
    );
    expect(attachJobRows(rows, "").map((r) => r.opportunityId)).toEqual(["o3", "o2", "o1"]);
    expect(attachJobRows(rows, "hopital nurse").map((r) => r.opportunityId)).toEqual(["o3", "o1"]);
    expect(attachJobRows(rows, "cashier")).toHaveLength(1);
  });
});

describe("usedForJobs", () => {
  const jobs = new Map<string, JobName>([
    ["o1", { organization: "Acme", role: "Nurse", applicationId: "a1", toApplyId: null }],
    ["o2", { organization: "Birch", role: "", applicationId: null, toApplyId: "t2" }],
  ]);

  it("names each job as it is now and links its page, submitted first", () => {
    const lines = usedForJobs([link({ id: "x", opportunityId: "o2" }), link({ id: "y", opportunityId: "o1", use: "submitted" })], jobs);
    expect(lines).toEqual([
      { id: "y", title: "Acme · Nurse", href: "/tabs/applications/a1", submitted: true },
      { id: "x", title: "Birch", href: "/tabs/applications/to-apply/t2", submitted: false },
    ]);
  });

  it("orders lines of the same use by when they were linked", () => {
    const lines = usedForJobs([link({ id: "late", linked: "2026-12-05T00:00:00Z" }), link({ id: "early", linked: "2026-12-02T00:00:00Z" })], jobs);
    expect(lines.map((l) => l.id)).toEqual(["early", "late"]);
  });

  it("a job that's gone says so, and names that couldn't be read still list the link", () => {
    expect(usedForJobs([link({ opportunityId: "gone" })], jobs)[0]).toMatchObject({ title: "A removed job", href: null });
    expect(usedForJobs([link()], null)[0]).toMatchObject({ title: "A job", href: null });
    expect(usedForJobs(undefined, jobs)).toEqual([]);
  });
});

describe("names and pickers", () => {
  it("a new document is named after its file, without the extension", () => {
    expect(documentNameFromFile("Jane Doe Resume 2026.pdf")).toBe("Jane Doe Resume 2026");
    expect(documentNameFromFile("cover.letter.final.docx")).toBe("cover.letter.final");
    expect(documentNameFromFile("README")).toBe("README");
    expect(documentNameFromFile(".pdf")).toBe(".pdf");
    expect(documentNameFromFile(`${"a".repeat(250)}.pdf`)).toHaveLength(200);
  });

  it("pickers leave out archived documents and the one it's already in, by kind then name", () => {
    const docs = [
      doc({ id: "cl", kind: "cover_letter", name: "Apple" }),
      doc({ id: "r2", kind: "resume", name: "zeta" }),
      doc({ id: "r1", kind: "resume", name: "Alpha" }),
      doc({ id: "old", kind: "resume", name: "Beta", archived: true }),
    ];
    expect(documentChoices(docs).map((d) => d.id)).toEqual(["r1", "r2", "cl"]);
    expect(documentChoices(docs, "r1").map((d) => d.id)).toEqual(["r2", "cl"]);
  });
});

describe("files already on applications", () => {
  it("name their job and link its page", () => {
    expect(legacyFileJob({ company: "Acme", position: "Nurse", applicationId: "a1", toApplyId: "t1" })).toEqual({ title: "Acme · Nurse", href: "/tabs/applications/a1" });
    expect(legacyFileJob({ company: null, position: null, applicationId: null, toApplyId: "t1" })).toEqual({ title: "A job", href: "/tabs/applications/to-apply/t1" });
    expect(legacyFileJob({ company: "Acme", position: null, applicationId: null, toApplyId: null })).toEqual({ title: "Acme", href: null });
  });

  it("copy in as a Resume when it's a resume PDF, else Other, named after the file", () => {
    expect(legacyCopyDefaults({ sourceTable: "application_resumes", fileName: "resume_acme.pdf" })).toEqual({ kind: "resume", name: "resume_acme" });
    expect(legacyCopyDefaults({ sourceTable: "job_attachments", fileName: "Portfolio.pdf" })).toEqual({ kind: "other", name: "Portfolio" });
  });
});

describe("Documents, inside the Resume card", () => {
  it("has no card of its own: Resume follows Applications and sits in Recruiting where Documents and the Resume cards were", () => {
    const ids = GROUPABLE_CARDS.map((c) => c.id as string);
    expect(ids).not.toContain("documents");
    expect(GROUPABLE_CARDS.find((c) => c.id === "resume")).toMatchObject({ follows: "applications", href: "/tabs/resume" });
    const recruiting: readonly string[] = SEEDS.find((g) => g.name === "Recruiting")!.members;
    expect(recruiting.at(-1)).toBe("resume");
    expect(recruiting).not.toContain("documents");
  });

  it("opens the Resume page inside a group too", () => {
    expect(readFileSync(`${ROOT}app/tabs/group/[id]/GroupMember.tsx`, "utf8")).toContain('case "resume": return <ResumePage documentsOpen={false} />;');
  });
});
