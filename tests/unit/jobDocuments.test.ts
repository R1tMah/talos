// The job page's documents section (components/documents/job/): which library versions the
// picker offers, what a choice does by the one-per-kind rule, the default use by job state,
// the quiet "library moved on" note, and the row text, which comes from the snapshot only.

import { describe, expect, it } from "vitest";
import { defaultDocumentUse } from "@/lib/documents/defaultDocumentUse";
import { documentLinkPlan } from "@/lib/documents/documentLinkPlan";
import { documentWriteError } from "@/lib/documents/documentWriteError";
import type { DocumentVersion, LibraryDocument, OpportunityDocument } from "@/lib/documents/LibraryDocument";
import { libraryNote } from "@/lib/documents/libraryNote";
import { linkedDocumentText } from "@/lib/documents/linkedDocumentText";
import { mergeDocumentWrites } from "@/lib/documents/mergeDocumentWrites";
import type { DocumentWriteSaved } from "@/lib/documents/parseDocumentWrite";
import { pickerGroups } from "@/lib/documents/pickerGroups";
import { versionChoiceLabel } from "@/lib/documents/versionChoiceLabel";

const ver = (o: Partial<DocumentVersion> = {}): DocumentVersion => ({
  id: "v1", documentId: "d1", format: "file", source: "upload", label: null, path: "u/d1/f1", fileName: "Resume.pdf",
  fileType: "application/pdf", bytes: 1000, url: null, duplicatedFromId: null, copiedFrom: null, archived: false,
  created: "2026-12-01T12:00:00Z", ...o,
});
const doc = (o: Partial<LibraryDocument> = {}): LibraryDocument => ({
  id: "d1", kind: "resume", name: "General resume", workingCopy: null, versions: [], archived: false,
  created: "2026-12-01T12:00:00Z", updated: "2026-12-01T12:00:00Z", ...o,
});
const link = (o: Partial<OpportunityDocument> = {}): OpportunityDocument => ({
  id: "l1", opportunityId: "o1", versionId: "v1", documentId: "d1", use: "intended", submittedAt: null,
  documentName: "General resume", documentKind: "resume", versionLabel: null, format: "file", path: "u/d1/f1",
  fileName: "Resume.pdf", fileType: "application/pdf", bytes: 1000, url: null, linked: "2026-12-05T12:00:00Z", ...o,
});

describe("pickerGroups", () => {
  it("groups unarchived documents by kind in picker order, skipping empty kinds", () => {
    const groups = pickerGroups([
      doc({ id: "c", kind: "cover_letter", name: "Letter" }),
      doc({ id: "r1", kind: "resume" }),
      doc({ id: "gone", kind: "cv", archived: true }),
      doc({ id: "r2", kind: "resume" }),
    ]);
    expect(groups.map((g) => [g.label, g.documents.map((d) => d.document.id)])).toEqual([
      ["Resume", ["r1", "r2"]],
      ["Cover letter", ["c"]],
    ]);
  });

  it("defaults to the working copy, else the newest unarchived version, and lists archived ones last", () => {
    const v3 = ver({ id: "v3", created: "2026-12-03T12:00:00Z" });
    const v2 = ver({ id: "v2", created: "2026-12-02T12:00:00Z", archived: true });
    const v1 = ver({ id: "v1" });
    const [withWc] = pickerGroups([doc({ workingCopy: v1, versions: [v3, v2, v1] })])[0].documents;
    expect(withWc.defaultVersion?.id).toBe("v1");
    expect(withWc.choices.map((v) => v.id)).toEqual(["v3", "v1", "v2"]);
    const [noWc] = pickerGroups([doc({ versions: [v2, v1] })])[0].documents;
    expect(noWc.defaultVersion?.id).toBe("v1");
    const [onlyArchived] = pickerGroups([doc({ versions: [v2] })])[0].documents;
    expect(onlyArchived.defaultVersion).toBeNull();
    expect(onlyArchived.choices.map((v) => v.id)).toEqual(["v2"]);
  });
});

describe("defaultDocumentUse", () => {
  it("is submitted for an applied job and intended for a saved one", () => {
    expect(defaultDocumentUse("application")).toBe("submitted");
    expect(defaultDocumentUse("reminder")).toBe("intended");
  });
});

describe("documentLinkPlan", () => {
  it("links straight away when the job has no document of that kind", () => {
    expect(documentLinkPlan([link({ documentKind: "cover_letter" })], "resume", "v9")).toEqual({ step: "link" });
  });

  it("asks before adding a second of a kind, naming every one it would replace", () => {
    const a = link({ id: "a" });
    const b = link({ id: "b", versionId: "v2" });
    expect(documentLinkPlan([a, b, link({ id: "c", documentKind: "cv", versionId: "v5" })], "resume", "v9")).toEqual({ step: "ask", replaces: [a, b] });
  });

  it("says when that exact version is on the job already", () => {
    const a = link({ id: "a", versionId: "v9", documentKind: "cv" });
    expect(documentLinkPlan([a], "resume", "v9")).toEqual({ step: "already", link: a });
  });
});

describe("libraryNote", () => {
  const v1 = ver({ id: "v1" });
  const v2 = ver({ id: "v2", created: "2026-12-10T12:00:00Z" });

  it("says nothing while the library still has that version as its working copy, or isn't loaded", () => {
    expect(libraryNote(link(), [doc({ workingCopy: v1, versions: [v1] })])).toBeNull();
    expect(libraryNote(link(), null)).toBeNull();
  });

  it("notes a newer working copy, but not an older one", () => {
    expect(libraryNote(link(), [doc({ workingCopy: v2, versions: [v2, v1] })])).toBe("Your library has a newer version");
    expect(libraryNote(link({ versionId: "v2" }), [doc({ workingCopy: v1, versions: [v2, v1] })])).toBeNull();
  });

  it("compares with the link's date when its version was removed from the library", () => {
    const old = ver({ id: "v0", created: "2026-11-01T12:00:00Z" });
    expect(libraryNote(link(), [doc({ workingCopy: v2, versions: [v2] })])).toBe("Your library has a newer version");
    expect(libraryNote(link(), [doc({ workingCopy: old, versions: [old] })])).toBeNull();
  });

  it("notes a removed or archived document", () => {
    expect(libraryNote(link(), [])).toBe("Removed from your library");
    expect(libraryNote(link(), [doc({ archived: true, workingCopy: v1, versions: [v1] })])).toBe("Archived in your library");
  });
});

describe("linkedDocumentText", () => {
  it("shows the snapshot's names, not the library's", () => {
    expect(linkedDocumentText(link({ versionLabel: "Fall 2026" }))).toEqual({
      kind: "Resume", name: "General resume", detail: "Fall 2026 · PDF · linked Dec 5", marker: "Intended",
    });
  });

  it("falls back to the file name, or a link's site, and marks submitted with its day", () => {
    expect(linkedDocumentText(link({ use: "submitted", submittedAt: "2026-12-07T12:00:00Z" }))).toMatchObject({
      detail: "Resume.pdf · PDF · linked Dec 5", marker: "Submitted Dec 7",
    });
    expect(linkedDocumentText(link({ format: "link", documentKind: "portfolio", url: "https://www.example.com/me", fileName: null, fileType: null, path: null }))).toMatchObject({
      kind: "Portfolio", detail: "example.com · Link · linked Dec 5",
    });
  });
});

describe("versionChoiceLabel", () => {
  it("names a version and marks the working copy and archived ones", () => {
    expect(versionChoiceLabel(ver({ label: "v3" }), "v1")).toBe("v3 · Dec 1 · working copy");
    expect(versionChoiceLabel(ver({ id: "v2", archived: true }), "v1")).toBe("Resume.pdf · Dec 1 · archived");
  });
});

describe("mergeDocumentWrites", () => {
  const saved = (ids: string[], row = "x"): DocumentWriteSaved => ({
    status: "saved", row, documentId: "d", versionId: "v", actionId: ids[ids.length - 1] ?? null, actionIds: ids,
  });

  it("keeps every action in the order written, with the last as the one to name", () => {
    const m = mergeDocumentWrites(saved(["a1"], "new"), saved(["b1"]), saved(["c1", "c2"]));
    expect(m.actionIds).toEqual(["a1", "b1", "c1", "c2"]);
    expect(m.actionId).toBe("c2");
    expect(m.row).toBe("new");
  });

  it("skips writes that changed nothing", () => {
    expect(mergeDocumentWrites(saved([]), saved(["b1"])).actionId).toBe("b1");
    expect(mergeDocumentWrites(saved([])).actionId).toBeNull();
  });
});

describe("documentWriteError", () => {
  it("shows the database's sentence for an invalid write, and a plain line otherwise", () => {
    expect(documentWriteError({ status: "invalid", detail: "Name is too long." })).toBe("Name is too long.");
    expect(documentWriteError({ status: "not_found" })).toBe("It was removed. Reload and try again.");
    expect(documentWriteError({ status: "failed" })).toBe("Couldn't save. Try again.");
  });
});
