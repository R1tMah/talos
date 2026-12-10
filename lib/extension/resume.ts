// /api/extension/resume, after the token check: a resume PDF the extension picked up from an
// Overleaf download, attached to the job the owner just saved with it. The same two steps as
// the Resume tab's attach (lib/resumeData.ts): upload to the private 'resumes' bucket, then
// attach_resume_pdf, which checks the file (a PDF, at most 5 MB), names it and logs it for Undo.
// Logged as the extension's write, so the extension's Undo (extension_undo) takes it back.

import { randomUUID } from "node:crypto";
import { EXTENSION_TOOL, type Outcome } from "./capture";
import type { ExtensionDb } from "./token";
import { pdfPath } from "@/lib/resume";

/** attach_resume_pdf's own limit. */
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The job, as the capture's answer named it: `row.kind` and `row.id`. */
export type ResumeTarget = { kind: "application" | "to_apply"; id: string };

export function resumeTarget(url: string): ResumeTarget | null {
  const q = new URL(url).searchParams;
  const kind = q.get("kind");
  const id = q.get("id") ?? "";
  if ((kind !== "application" && kind !== "to_apply") || !UUID.test(id)) return null;
  return { kind, id };
}

export const isPdf = (b: Uint8Array) => b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d; // %PDF-

const changed: Outcome = { http: 409, body: { status: "changed", error: "That job was removed in TALOS, so the resume wasn't attached." } };

export async function runResumeAttach(db: ExtensionDb, userId: string, target: ResumeTarget | null, pdf: Uint8Array): Promise<Outcome> {
  if (!target) return { http: 400, body: { status: "invalid", error: "Say which job: kind (application or to_apply) and id." } };
  if (!isPdf(pdf)) return { http: 400, body: { status: "invalid", error: "That download isn't a PDF." } };
  if (pdf.length > MAX_RESUME_BYTES) return { http: 400, body: { status: "invalid", error: "The PDF must be at most 5 MB." } };

  // A to-apply item that's been applied to since keeps its files on the application.
  let parent: { kind: "application" | "reminder"; id: string } = target.kind === "application" ? { kind: "application", id: target.id } : { kind: "reminder", id: target.id };
  if (target.kind === "to_apply") {
    const r = await db.from("application_reminders").select("application_id, deleted_at").eq("id", target.id).maybeSingle();
    if (r.error) return fail("read_reminder", r.error.code);
    if (!r.data || r.data.deleted_at) return changed;
    if (r.data.application_id) parent = { kind: "application", id: r.data.application_id };
  }

  const path = pdfPath(userId, parent.id, randomUUID());
  const up = await db.storage.from("resumes").upload(path, pdf, { contentType: "application/pdf", upsert: false, cacheControl: "0" });
  if (up.error) return fail("upload", up.error.name);

  const out = await db.rpc("attach_resume_pdf", {
    p_application_id: parent.kind === "application" ? parent.id : null,
    p_reminder_id: parent.kind === "reminder" ? parent.id : null,
    p_path: path,
    p_tool: EXTENSION_TOOL,
  } as never);
  const r = out.data as { status?: string; detail?: string; action_id?: string | null; row?: { pdf_name?: string | null } } | null;
  // The write may have committed before the reply was lost: unknown, never "not attached".
  if (out.error || !r) return unknown(out.error?.code);
  switch (r.status) {
    case "saved":
      return { http: 200, body: { status: "saved", action_id: r.action_id ?? null, pdf_name: r.row?.pdf_name ?? null } };
    case "invalid":
      return { http: 400, body: { status: "invalid", error: r.detail ?? "The resume wasn't attached." } };
    case "not_found":
      return changed;
    default:
      return unknown(String(r.status));
  }
}

function fail(what: string, code?: string): Outcome {
  console.error(`extension resume ${what}:`, code ?? "no data");
  return { http: 500, body: { status: "error", error: "TALOS couldn't attach the resume. Nothing was attached; attach it in TALOS instead." } };
}

function unknown(code?: string): Outcome {
  console.error("extension resume attach:", code ?? "no data");
  return { http: 502, body: { status: "unknown", error: "It isn't known whether the resume was attached. Check the job in TALOS." } };
}
