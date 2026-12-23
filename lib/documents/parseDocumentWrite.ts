// No "use client": pure, so it's unit tested.

import type { Json } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";

export type DocumentWriteSaved = {
  status: "saved";
  /** The row the function wrote: the document, version or link (see the contract per function). */
  row: Json | null;
  documentId: string | null;
  versionId: string | null;
  /** The action to name in an Undo toast: the last one written. Null when nothing changed. */
  actionId: string | null;
  /** Every action written, in order. Undo them newest first (announceDocumentWrite does). */
  actionIds: string[];
};

export type DocumentWrite =
  | DocumentWriteSaved
  | { status: "not_found" }
  | { status: "invalid"; detail: string }
  | { status: "unavailable" }
  | { status: "failed" };

type Out = { status?: string; detail?: string; row?: Json; document?: Json; version?: Json; action_id?: string | null; action_ids?: string[] | null };

const idOf = (j: Json | undefined) => (j && typeof j === "object" && !Array.isArray(j) && typeof j.id === "string" ? j.id : null);
const field = (j: Json | undefined, k: string) => (j && typeof j === "object" && !Array.isArray(j) && typeof j[k] === "string" ? (j[k] as string) : null);

/**
 * A write function's jsonb as a result. documentId and versionId are filled from whichever of
 * row, document and version the function returned, so a caller needn't know its shape.
 */
export function parseDocumentWrite(res: { data: Json | null; error: { code?: string } | null }, table: "documents" | "document_versions" | "opportunity_documents"): DocumentWrite {
  if (isMissingDbObject(res.error)) return { status: "unavailable" };
  const out = res.data as Out | null;
  if (res.error || !out || typeof out !== "object") return { status: "failed" };
  if (out.status === "not_found") return { status: "not_found" };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  if (out.status !== "saved") return { status: "failed" };
  const actionId = out.action_id ?? null;
  const row = out.row ?? null;
  return {
    status: "saved",
    row,
    documentId: table === "documents" ? idOf(row ?? undefined) : idOf(out.document) ?? field(row ?? undefined, "document_id"),
    versionId: table === "document_versions" ? idOf(row ?? undefined) : table === "documents" ? idOf(out.version) : field(row ?? undefined, "version_id"),
    actionId,
    actionIds: out.action_ids?.length ? out.action_ids : actionId ? [actionId] : [],
  };
}
