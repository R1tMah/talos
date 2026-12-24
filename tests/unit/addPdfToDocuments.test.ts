// @vitest-environment happy-dom
// 9D-04 hand-off to 9C: a resume PDF attached to a job is copied into Documents with 9C's own
// legacy-copy path (the original row and file stay), then linked to that job.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LegacyDocumentFile } from "@/lib/documents/LibraryDocument";

const calls: unknown[][] = [];
let rpcAnswers: Record<string, unknown> = {};
const query = (table: string) => {
  calls.push(["from", table]);
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "eq", "is", "in"]) b[m] = () => b;
  for (const m of ["update", "insert", "upsert", "delete"]) b[m] = () => (calls.push([m, table]), b);
  b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  return b;
};
const client = {
  from: query,
  rpc: async (fn: string, args: Record<string, unknown>) => (calls.push(["rpc", fn, args]), { data: rpcAnswers[fn] ?? null, error: null }),
  auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) },
  storage: {
    from: (bucket: string) => ({
      download: async (path: string) => (calls.push(["download", bucket, path]), { data: new Blob(["%PDF-1.4"], { type: "application/pdf" }), error: null }),
      upload: async (path: string) => (calls.push(["upload", bucket, path]), { error: null }),
    }),
  },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { AddPdfToDocuments } = await import("@/components/resume/AddPdfToDocuments");
const { onToast } = await import("@/lib/undo");

const PDF: LegacyDocumentFile = {
  sourceTable: "application_resumes", sourceId: "r1", bucket: "resumes", path: "u1/app1/r1.pdf", fileName: "resume_12_03_2026_northwind.pdf",
  fileType: "application/pdf", bytes: 1200, created: "2026-12-03T15:00:00Z", opportunityId: "o1", applicationId: "app1", toApplyId: null,
  company: "Northwind Clinic", position: "Charge Nurse", copiedVersionId: null,
};

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  calls.length = 0;
  rpcAnswers = {
    create_document: { status: "saved", row: { id: "d1" }, version: { id: "v1" }, action_id: "a3", action_ids: ["a1", "a2", "a3"] },
    link_document_version: { status: "saved", row: { id: "l1" }, action_id: "a4" },
  };
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function render(el: ReturnType<typeof createElement>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(el));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === text)!;

async function addFor(kind: "application" | "reminder", id: string) {
  const done = vi.fn();
  const toasts: string[] = [];
  const off = onToast((t) => toasts.push(t.text));
  await render(createElement(AddPdfToDocuments, { owner: { kind, id }, file: PDF, onDone: done }));
  await act(async () => button("Add to Documents").click());
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  await act(async () => button("Add to library").click());
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  off();
  return { done, toasts };
}

it("copies the PDF through 9C's legacy copy, then links the copy to this application as sent", async () => {
  const { done, toasts } = await addFor("application", "app1");
  const rpcs = calls.filter((c) => c[0] === "rpc");
  expect(rpcs.map((c) => c[1])).toEqual(["create_document", "link_document_version"]);
  expect(rpcs[0][2]).toMatchObject({ p_kind: "resume", p_copied_from_table: "application_resumes", p_copied_from_id: "r1", p_file_name: PDF.fileName });
  expect(rpcs[1][2]).toEqual({ p_record_id: "app1", p_version_id: "v1", p_use: "submitted" });
  // The original is only read: downloaded from its bucket, never written.
  expect(calls).toContainEqual(["download", "resumes", "u1/app1/r1.pdf"]);
  expect(calls.some((c) => ["update", "insert", "upsert", "delete"].includes(c[0] as string))).toBe(false);
  expect(calls.some((c) => c[0] === "upload" && c[1] !== "documents")).toBe(false);
  expect(toasts.at(-1)).toBe("Saved: added to Documents and linked to this job");
  expect(done).toHaveBeenCalled();
});

it("a saved role's PDF is linked as intended", async () => {
  await addFor("reminder", "rem1");
  const link = calls.find((c) => c[0] === "rpc" && c[1] === "link_document_version")!;
  expect(link[2]).toEqual({ p_record_id: "rem1", p_version_id: "v1", p_use: "intended" });
});
