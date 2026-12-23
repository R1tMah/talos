// The document library's data layer (lib/documents/): the checks made before writing, the
// rows → library and link shapes, the write results and their Undo order, the upload retry,
// and static checks against the migration (20261223170000_document_library.sql). The database
// side is in scripts/check-document-library.mjs and tests/db/document_library.sql.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { describeRow } from "@/lib/actionText";
import { ATTACHMENT_TYPES } from "@/lib/jobAttachments";
import { checkDocumentFile } from "@/lib/documents/checkDocumentFile";
import { checkDocumentLink } from "@/lib/documents/checkDocumentLink";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentFilePath } from "@/lib/documents/documentFilePath";
import { documentSnapshot } from "@/lib/documents/documentSnapshot";
import { documentVersionFrom } from "@/lib/documents/documentVersionFrom";
import { libraryFrom } from "@/lib/documents/libraryFrom";
import { opportunityDocumentFrom } from "@/lib/documents/opportunityDocumentFrom";
import { parseDocumentWrite } from "@/lib/documents/parseDocumentWrite";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => { throw new Error("pass a client"); } }));

const ROOT = new URL("../../", import.meta.url).pathname;
const migration = readFileSync(`${ROOT}supabase/migrations/20261223170000_document_library.sql`, "utf8");
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MB = 1024 * 1024;

type Tables = Database["public"]["Tables"];
const doc = (o: Partial<Tables["documents"]["Row"]> = {}): Tables["documents"]["Row"] => ({
  id: "d1", user_id: "u", kind: "resume", name: "General resume", current_version_id: null, archived_at: null, deleted_at: null,
  created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...o,
});
const ver = (o: Partial<Tables["document_versions"]["Row"]> = {}): Tables["document_versions"]["Row"] => ({
  id: "v1", user_id: "u", document_id: "d1", format: "file", source: "upload", label: null, file_path: "u/d1/f1", file_name: "Resume.pdf",
  file_type: "application/pdf", file_bytes: 1000, url: null, duplicated_from_id: null, copied_from_table: null, copied_from_id: null,
  archived_at: null, deleted_at: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...o,
});

describe("checkDocumentFile", () => {
  it("takes a PDF and a DOCX, with their types", () => {
    expect(checkDocumentFile({ name: "Resume.pdf", type: "application/pdf", size: 2 * MB })).toEqual({ ok: true, type: "application/pdf" });
    expect(checkDocumentFile({ name: "Resume.docx", type: DOCX, size: 1000 })).toEqual({ ok: true, type: DOCX });
  });
  it("takes a DOCX by its extension when iOS sends no type or a generic one", () => {
    expect(checkDocumentFile({ name: "Cover letter.DOCX", type: "", size: 1000 })).toEqual({ ok: true, type: DOCX });
    expect(checkDocumentFile({ name: "cv.docx", type: "application/octet-stream", size: 1000 })).toEqual({ ok: true, type: DOCX });
  });
  it("refuses an empty file and one over 10 MB, naming it", () => {
    expect(checkDocumentFile({ name: "blank.pdf", type: "application/pdf", size: 0 })).toEqual({ ok: false, reason: "blank.pdf is empty." });
    const big = checkDocumentFile({ name: "big.pdf", type: "application/pdf", size: 10 * MB + 1 });
    expect(big.ok).toBe(false);
    expect(!big.ok && big.reason).toMatch(/^big\.pdf is 10\.0 MB; the limit is 10 MB\.$/);
    expect(checkDocumentFile({ name: "edge.pdf", type: "application/pdf", size: 10 * MB }).ok).toBe(true);
  });
  it("refuses HTML and SVG, whatever the extension says", () => {
    expect(checkDocumentFile({ name: "page.html", type: "text/html", size: 10 }).ok).toBe(false);
    expect(checkDocumentFile({ name: "logo.svg", type: "image/svg+xml", size: 10 }).ok).toBe(false);
    expect(checkDocumentFile({ name: "page.htm", type: "", size: 10 }).ok).toBe(false);
  });
  it("allows exactly the bucket's types: the migration uses job_attachment_types(), which ATTACHMENT_TYPES mirrors", () => {
    expect(migration).toMatch(/values \('documents', 'documents', false, 10485760, public\.job_attachment_types\(\)\)/);
    for (const t of Object.keys(ATTACHMENT_TYPES)) expect(checkDocumentFile({ name: "x", type: t, size: 1 }).ok, t).toBe(true);
  });
});

describe("checkDocumentLink", () => {
  it("adds https:// to a bare host and keeps http(s) links", () => {
    expect(checkDocumentLink("  portfolio.example.com/me ")).toEqual({ ok: true, url: "https://portfolio.example.com/me" });
    expect(checkDocumentLink("http://example.com")).toEqual({ ok: true, url: "http://example.com" });
  });
  it("refuses other schemes, spaces, blanks and links over 2,048 characters", () => {
    expect(checkDocumentLink("javascript:alert(1)").ok).toBe(false);
    expect(checkDocumentLink("ftp://example.com/x").ok).toBe(false);
    expect(checkDocumentLink("my portfolio").ok).toBe(false);
    expect(checkDocumentLink("   ")).toEqual({ ok: false, reason: "Paste a link." });
    const long = `https://e.com/${"a".repeat(2048 - 14)}`;
    expect(checkDocumentLink(long).ok).toBe(true);
    expect(checkDocumentLink(`${long}a`)).toEqual({ ok: false, reason: "The link is over 2,048 characters." });
  });
});

describe("kinds and paths", () => {
  it("lists the kinds the migration allows, in order", () => {
    const allowed = /kind text not null check \(kind in \(([^)]*)\)\)/.exec(migration)![1].match(/'([a-z_]+)'/g)!.map((s) => s.slice(1, -1));
    expect(DOCUMENT_KINDS.map((k) => k.key)).toEqual(allowed);
  });
  it("builds '{user}/{document}/{file}', the shape the insert policy takes", () => {
    expect(documentFilePath("u1", "d1", "f1")).toBe("u1/d1/f1");
  });
});

describe("libraryFrom", () => {
  it("joins each live document with its live versions, newest first, and its working copy", () => {
    const lib = libraryFrom(
      [doc({ current_version_id: "v2" })],
      [ver({ id: "v1" }), ver({ id: "v2", created_at: "2026-12-03T00:00:00Z", label: "v2" }), ver({ id: "v3", deleted_at: "2026-12-04T00:00:00Z" })],
    );
    expect(lib).toHaveLength(1);
    expect(lib[0].versions.map((v) => v.id)).toEqual(["v2", "v1"]);
    expect(lib[0].workingCopy?.id).toBe("v2");
  });
  it("leaves out removed documents and keeps archived ones, flagged", () => {
    const lib = libraryFrom([doc({ id: "a", archived_at: "x" }), doc({ id: "b", deleted_at: "x" })], []);
    expect(lib.map((d) => [d.id, d.archived])).toEqual([["a", true]]);
  });
  it("reads a working copy that points at a removed version as none", () => {
    const lib = libraryFrom([doc({ current_version_id: "v1" })], [ver({ id: "v1", deleted_at: "x" })]);
    expect(lib[0].workingCopy).toBeNull();
  });
  it("puts the most recently changed document first", () => {
    const lib = libraryFrom([doc({ id: "old" }), doc({ id: "new", updated_at: "2026-12-09T00:00:00Z" })], []);
    expect(lib.map((d) => d.id)).toEqual(["new", "old"]);
  });
});

describe("snapshots", () => {
  const linkRow = (o: Partial<Tables["opportunity_documents"]["Row"]> = {}): Tables["opportunity_documents"]["Row"] => ({
    id: "l1", user_id: "u", opportunity_id: "o1", version_id: "v1", document_id: "d1", use: "intended", submitted_at: null,
    document_name: "General resume", document_kind: "resume", version_label: "Fall 2026", format: "file", file_path: "u/d1/f1",
    file_name: "Resume.pdf", file_type: "application/pdf", file_bytes: 1000, url: null,
    created_at: "2026-12-05T00:00:00Z", updated_at: "2026-12-05T00:00:00Z", deleted_at: null, ...o,
  });

  it("takes the document's name and kind and the version's label and file", () => {
    const [d] = libraryFrom([doc()], [ver({ label: "Fall 2026" })]);
    expect(documentSnapshot(d, d.versions[0])).toEqual({
      documentName: "General resume", documentKind: "resume", versionLabel: "Fall 2026", format: "file",
      path: "u/d1/f1", fileName: "Resume.pdf", fileType: "application/pdf", bytes: 1000, url: null,
    });
  });
  it("of a link version keeps its url and no file", () => {
    const v = documentVersionFrom(ver({ format: "link", source: "link", file_path: null, file_name: null, file_type: null, file_bytes: null, url: "https://x.com" }));
    expect(documentSnapshot({ name: "Site", kind: "portfolio" }, v)).toMatchObject({ format: "link", url: "https://x.com", path: null, fileName: null });
  });
  it("shows a link as it was linked: the snapshot, not the library's current values", () => {
    const linked = opportunityDocumentFrom(linkRow());
    // The library has moved on: renamed, a new label, another working copy.
    const [now] = libraryFrom([doc({ name: "Renamed", current_version_id: "v9" })], [ver({ label: "changed" }), ver({ id: "v9" })]);
    expect(now.name).toBe("Renamed");
    expect(linked).toMatchObject({ documentName: "General resume", versionLabel: "Fall 2026", versionId: "v1", path: "u/d1/f1", use: "intended" });
  });
  it("reads a submitted link's use and time", () => {
    expect(opportunityDocumentFrom(linkRow({ use: "submitted", submitted_at: "2026-12-06T00:00:00Z" }))).toMatchObject({ use: "submitted", submittedAt: "2026-12-06T00:00:00Z" });
  });
  it("mirrors the trigger's snapshot columns exactly", () => {
    const trigger = migration.split("function public.opportunity_document_guard()")[1].split("return new;")[0];
    const set = [...trigger.matchAll(/new\.(\w+) := v_(?:doc|version)\.(\w+);/g)].map((m) => [m[1], m[2]]);
    expect(set).toEqual([
      ["document_id", "id"], ["document_name", "name"], ["document_kind", "kind"], ["version_label", "label"], ["format", "format"],
      ["file_path", "file_path"], ["file_name", "file_name"], ["file_type", "file_type"], ["file_bytes", "file_bytes"], ["url", "url"],
    ]);
  });
});

describe("parseDocumentWrite", () => {
  it("reads a multi-step create: ids from row and version, every action in order", () => {
    const w = parseDocumentWrite({
      data: { status: "saved", row: { id: "d1" }, version: { id: "v1" }, action_id: "a3", action_ids: ["a1", "a2", "a3"] },
      error: null,
    }, "documents");
    expect(w).toEqual({ status: "saved", row: { id: "d1" }, documentId: "d1", versionId: "v1", actionId: "a3", actionIds: ["a1", "a2", "a3"] });
  });
  it("reads a single action, a version's document and a link's version", () => {
    expect(parseDocumentWrite({ data: { status: "saved", row: { id: "v1", document_id: "d1" }, action_id: "a1" }, error: null }, "document_versions"))
      .toMatchObject({ documentId: "d1", versionId: "v1", actionIds: ["a1"] });
    expect(parseDocumentWrite({ data: { status: "saved", row: { id: "l1", version_id: "v1", document_id: "d1" }, action_id: null }, error: null }, "opportunity_documents"))
      .toMatchObject({ documentId: "d1", versionId: "v1", actionId: null, actionIds: [] });
  });
  it("passes on not_found and invalid, and reads a missing function as unavailable", () => {
    expect(parseDocumentWrite({ data: { status: "not_found" }, error: null }, "documents")).toEqual({ status: "not_found" });
    expect(parseDocumentWrite({ data: { status: "invalid", detail: "A name is required." }, error: null }, "documents")).toEqual({ status: "invalid", detail: "A name is required." });
    expect(parseDocumentWrite({ data: null, error: { code: "PGRST202" } }, "documents")).toEqual({ status: "unavailable" });
    expect(parseDocumentWrite({ data: null, error: { code: "57014" } }, "documents")).toEqual({ status: "failed" });
  });
  it("matches the migration: multi-action writes return action_id as the last of action_ids", () => {
    expect(migration).toMatch(/'action_id', v_doc_action, 'action_ids', jsonb_build_array\(v_action, v_doc_action\)/);
  });
});

describe("uploads", () => {
  // A fake client: records calls, answers as told.
  function fakeDb(answers: { upload?: { error: { message: string } | null }; rpc?: Record<string, unknown> }) {
    const calls: unknown[][] = [];
    const db = {
      auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) },
      storage: {
        from: (bucket: string) => ({
          upload: async (path: string, _b: Blob, o: unknown) => (calls.push(["upload", bucket, path, o]), answers.upload ?? { error: null }),
        }),
      },
      rpc: async (fn: string, args: Record<string, unknown>) => (calls.push(["rpc", fn, args]), { data: answers.rpc?.[fn] ?? null, error: null }),
    };
    return { db: db as unknown as SupabaseClient<Database>, calls };
  }
  const file = (name: string, type: string) => new File(["%PDF-1.4"], name, { type });

  it("one-step upload: into '{user}/{new document}/{uuid}', then create_document with that document id", async () => {
    const { documentsApi } = await import("@/lib/documents/documentsApi");
    const { db, calls } = fakeDb({ rpc: { create_document: { status: "saved", row: { id: "x" }, version: { id: "v" }, action_id: "a3", action_ids: ["a1", "a2", "a3"] } } });
    const out = await documentsApi.createWithFile({ kind: "resume", name: "General" }, file("Resume.docx", ""), null, db);
    expect(out.status).toBe("saved");
    const [, bucket, path, opts] = calls[0] as [string, string, string, { contentType: string }];
    expect(bucket).toBe("documents");
    expect(path).toMatch(/^u1\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/);
    expect(opts.contentType).toBe(DOCX);
    const args = (calls[1] as [string, string, Record<string, unknown>])[2];
    expect(args).toMatchObject({ p_kind: "resume", p_name: "General", p_path: path, p_document_id: path.split("/")[1], p_file_name: "Resume.docx" });
  });

  it("a failed record keeps the upload's path, and Retry records it without uploading again", async () => {
    const { documentsApi } = await import("@/lib/documents/documentsApi");
    const first = fakeDb({ rpc: {} });
    const out = await documentsApi.addFile("d1", file("cv.pdf", "application/pdf"), {}, null, first.db);
    expect(out.status).toBe("failed");
    const path = out.status === "failed" ? out.path : null;
    expect(path).toMatch(/^u1\/d1\//);
    const retry = fakeDb({ rpc: { add_document_version: { status: "saved", row: { id: "v2", document_id: "d1" }, action_id: "a1" } } });
    const again = await documentsApi.addFile("d1", file("cv.pdf", "application/pdf"), {}, path, retry.db);
    expect(again.status).toBe("saved");
    expect(retry.calls.map((c) => c[0])).toEqual(["rpc"]);
    expect((retry.calls[0] as [string, string, Record<string, unknown>])[2]).toMatchObject({ p_path: path, p_make_current: true });
  });

  it("refuses a bad file before uploading, and says Storage's size refusal plainly", async () => {
    const { documentsApi } = await import("@/lib/documents/documentsApi");
    const a = fakeDb({});
    expect(await documentsApi.addFile("d1", file("x.html", "text/html"), {}, null, a.db)).toMatchObject({ status: "refused" });
    expect(a.calls).toEqual([]);
    const b = fakeDb({ upload: { error: { message: "Payload too large" } } });
    expect(await documentsApi.addFile("d1", file("big.pdf", "application/pdf"), {}, null, b.db)).toEqual({ status: "refused", reason: "big.pdf is over 10 MB." });
  });
});

describe("privacy and contract", () => {
  const files = (dir: string): string[] =>
    readdirSync(join(ROOT, dir)).flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));

  it("no chat, MCP, review packet or weekly email code reads the library", () => {
    const ai = [...files("lib/chat"), ...files("lib/agent"), ...files("app/api/mcp"), ...files("app/api/chat"), ...files("app/api/email"), "lib/reviewPacket.ts"];
    expect(ai.length).toBeGreaterThan(5);
    const hits = ai.filter((f) => /\b(documents|document_versions|opportunity_documents|list_legacy_document_files|list_opportunity_documents)\b|lib\/documents\//.test(readFileSync(join(ROOT, f), "utf8")));
    expect(hits).toEqual([]);
  });

  it("describes library actions by kind only, never a name, label or file", () => {
    expect(describeRow("documents", { name: "Secret plan", kind: "resume" })).toBe("library document");
    expect(describeRow("document_versions", { label: "v3 – nursing", file_name: "a.pdf", format: "file" })).toBe("document version");
    expect(describeRow("opportunity_documents", { document_name: "Secret plan" })).toBe("job's document");
  });

  it("the contract names every write and read function the migration grants", () => {
    const contract = readFileSync(`${ROOT}docs/recruiting/document-library-contract.md`, "utf8");
    const granted = migration.split("grant execute on function")[1].split("to authenticated")[0];
    const fns = [...granted.matchAll(/public\.(\w+)\(/g)].map((m) => m[1]);
    expect(fns.length).toBeGreaterThan(10);
    expect(fns.filter((f) => !contract.includes(f))).toEqual([]);
  });
});
