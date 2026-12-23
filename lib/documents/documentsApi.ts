"use client";

// The document library's writes (20261223170000_document_library). Each calls one database
// function, which logs public.actions, and returns its result without announcing it: pass a
// saved result to announceDocumentWrite for the Undo toast. Rules and errors are in
// docs/recruiting/document-library-contract.md.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { checkDocumentFile } from "./checkDocumentFile";
import { checkDocumentLink } from "./checkDocumentLink";
import type { DocumentKind, DocumentUse, DocumentVersion, LegacyDocumentFile } from "./LibraryDocument";
import { uploadDocumentFile } from "./uploadDocumentFile";
import { parseDocumentWrite, type DocumentWrite, type DocumentWriteSaved } from "./parseDocumentWrite";

type Db = SupabaseClient<Database>;

/**
 * An upload's outcome. "refused": the file or its name can't be saved (say `reason`).
 * "failed": try again; `path` is the upload that worked but wasn't recorded, so pass it back
 * as `uploaded` and Retry records it without uploading again (null: upload again).
 */
export type DocumentUpload = { status: "saved"; write: DocumentWriteSaved } | { status: "refused"; reason: string } | { status: "failed"; path: string | null };

function uploaded(w: DocumentWrite, path: string): DocumentUpload {
  if (w.status === "saved") return { status: "saved", write: w };
  if (w.status === "invalid") return { status: "refused", reason: w.detail };
  return { status: "failed", path };
}

/** The document folder a path was uploaded into: '{user}/{document}/{file}'. */
const folderOf = (path: string) => path.split("/")[1];

export const documentsApi = {
  /**
   * The one-step upload: a new document named `name` whose first version (and working copy)
   * is `file`. `uploaded` is a path from a failed try (see DocumentUpload).
   */
  createWithFile: async (
    doc: { kind: DocumentKind; name: string; label?: string | null },
    file: File,
    uploadedPath: string | null,
    db: Db = createClient(),
  ): Promise<DocumentUpload> => {
    const check = checkDocumentFile(file);
    if (!check.ok) return { status: "refused", reason: check.reason };
    let path = uploadedPath;
    if (!path) {
      const up = await uploadDocumentFile(db, crypto.randomUUID(), file, file.name, check.type);
      if ("refused" in up) return { status: "refused", reason: up.refused };
      if ("failed" in up) return { status: "failed", path: null };
      path = up.path;
    }
    const w = parseDocumentWrite(await db.rpc("create_document", {
      p_kind: doc.kind, p_name: doc.name, p_document_id: folderOf(path), p_path: path, p_file_name: file.name, p_label: doc.label ?? null,
    }), "documents");
    return uploaded(w, path);
  },

  /** A new version of `documentId` from `file`; it becomes the working copy unless makeCurrent is false. */
  addFile: async (
    documentId: string,
    file: File,
    opts: { label?: string | null; makeCurrent?: boolean },
    uploadedPath: string | null,
    db: Db = createClient(),
  ): Promise<DocumentUpload> => {
    const check = checkDocumentFile(file);
    if (!check.ok) return { status: "refused", reason: check.reason };
    let path = uploadedPath;
    if (!path) {
      const up = await uploadDocumentFile(db, documentId, file, file.name, check.type);
      if ("refused" in up) return { status: "refused", reason: up.refused };
      if ("failed" in up) return { status: "failed", path: null };
      path = up.path;
    }
    const w = parseDocumentWrite(await db.rpc("add_document_version", {
      p_document_id: documentId, p_path: path, p_file_name: file.name, p_label: opts.label ?? null, p_make_current: opts.makeCurrent ?? true,
    }), "document_versions");
    return uploaded(w, path);
  },

  /**
   * Copies a resume PDF or job attachment file into the library: downloads it from its own
   * bucket, uploads it as a new version (source 'legacy_copy') of a new document (`into.name`)
   * or of an existing one (`into.documentId`). The original row, path and file stay exactly
   * as they were.
   */
  copyLegacyFile: async (
    legacy: LegacyDocumentFile,
    into: { kind: DocumentKind; name: string } | { documentId: string; makeCurrent?: boolean },
    uploadedPath: string | null,
    db: Db = createClient(),
  ): Promise<DocumentUpload> => {
    let path = uploadedPath;
    if (!path) {
      const got = await db.storage.from(legacy.bucket).download(legacy.path);
      if (got.error || !got.data) return { status: "failed", path: null };
      const check = checkDocumentFile({ name: legacy.fileName, type: legacy.fileType ?? got.data.type, size: got.data.size });
      if (!check.ok) return { status: "refused", reason: check.reason };
      const up = await uploadDocumentFile(db, "documentId" in into ? into.documentId : crypto.randomUUID(), got.data, legacy.fileName, check.type);
      if ("refused" in up) return { status: "refused", reason: up.refused };
      if ("failed" in up) return { status: "failed", path: null };
      path = up.path;
    }
    const source = { p_path: path, p_file_name: legacy.fileName, p_copied_from_table: legacy.sourceTable, p_copied_from_id: legacy.sourceId };
    const w = "documentId" in into
      ? parseDocumentWrite(await db.rpc("add_document_version", { p_document_id: into.documentId, ...source, p_make_current: into.makeCurrent ?? true }), "document_versions")
      : parseDocumentWrite(await db.rpc("create_document", { p_kind: into.kind, p_name: into.name, p_document_id: folderOf(path), ...source }), "documents");
    return uploaded(w, path);
  },

  /** Whether an uploaded path is recorded: "live", "removed" or "none" (upload again only for none). Null when the read fails. */
  pathState: async (path: string, db: Db = createClient()): Promise<"live" | "removed" | "none" | null> => {
    const { data, error } = await db.rpc("document_path_state", { p_path: path });
    return error || (data !== "live" && data !== "removed" && data !== "none") ? null : data;
  },

  /** A new document with no version, or with a link as its first version. */
  create: async (doc: { kind: DocumentKind; name: string; url?: string; label?: string | null }, db: Db = createClient()): Promise<DocumentWrite> => {
    let url: string | null = null;
    if (doc.url !== undefined) {
      const link = checkDocumentLink(doc.url);
      if (!link.ok) return { status: "invalid", detail: link.reason };
      url = link.url;
    }
    return parseDocumentWrite(await db.rpc("create_document", { p_kind: doc.kind, p_name: doc.name, p_url: url, p_label: url ? doc.label ?? null : null }), "documents");
  },

  /** A link as a new version of `documentId`. */
  addLink: async (documentId: string, text: string, opts: { label?: string | null; makeCurrent?: boolean } = {}, db: Db = createClient()): Promise<DocumentWrite> => {
    const link = checkDocumentLink(text);
    if (!link.ok) return { status: "invalid", detail: link.reason };
    return parseDocumentWrite(await db.rpc("add_document_version", {
      p_document_id: documentId, p_url: link.url, p_label: opts.label ?? null, p_make_current: opts.makeCurrent ?? true,
    }), "document_versions");
  },

  /**
   * A copy of a version (same file, shared, or same link): into a new document (`into.name`;
   * it becomes that document's working copy), or into an existing one (by default not its
   * working copy). The label defaults to the original's.
   */
  duplicate: async (
    version: Pick<DocumentVersion, "id">,
    into: { kind: DocumentKind; name: string; label?: string | null } | { documentId: string; label?: string | null; makeCurrent?: boolean },
    db: Db = createClient(),
  ): Promise<DocumentWrite> =>
    "documentId" in into
      ? parseDocumentWrite(await db.rpc("add_document_version", {
          p_document_id: into.documentId, p_from_version_id: version.id, p_label: into.label ?? null, p_make_current: into.makeCurrent ?? false,
        }), "document_versions")
      : parseDocumentWrite(await db.rpc("create_document", {
          p_kind: into.kind, p_name: into.name, p_from_version_id: version.id, p_label: into.label ?? null,
        }), "documents"),

  /** Renames and/or changes the kind; undefined keeps that part. */
  update: async (documentId: string, change: { name?: string; kind?: DocumentKind }, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("update_document", { p_document_id: documentId, p_name: change.name ?? null, p_kind: change.kind ?? null }), "documents"),

  /** Sets the working copy (a live, unarchived version of this document), or clears it with null. */
  setWorkingCopy: async (documentId: string, versionId: string | null, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("set_document_working_copy", { p_document_id: documentId, p_version_id: versionId }), "documents"),

  /** A version's label; blank clears it. */
  setVersionLabel: async (versionId: string, label: string, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("set_document_version_label", { p_version_id: versionId, p_label: label }), "document_versions"),

  archiveDocument: async (documentId: string, archived: boolean, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("archive_document", { p_document_id: documentId, p_archived: archived }), "documents"),

  /** Soft delete; versions, files and every application's links stay. */
  removeDocument: async (documentId: string, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("remove_document", { p_document_id: documentId }), "documents"),

  /** Archives or unarchives a version; archiving the working copy clears it. */
  archiveVersion: async (versionId: string, archived: boolean, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("change_document_version", { p_version_id: versionId, p_change: archived ? "archive" : "unarchive" }), "document_versions"),

  /** Soft delete of a version; removing the working copy clears it. Applications that used it keep it. */
  removeVersion: async (versionId: string, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("change_document_version", { p_version_id: versionId, p_change: "remove" }), "document_versions"),

  /** Links a version to a job (any application or to-apply id), intended by default. Already linked: its use changes if different. */
  link: async (recordId: string, versionId: string, use: DocumentUse = "intended", db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("link_document_version", { p_record_id: recordId, p_version_id: versionId, p_use: use }), "opportunity_documents"),

  /** Marks a link submitted, or back to intended. */
  setUse: async (linkId: string, use: DocumentUse, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("set_opportunity_document_use", { p_id: linkId, p_use: use }), "opportunity_documents"),

  /** Soft delete of a link; the version stays in the library. */
  unlink: async (linkId: string, db: Db = createClient()) =>
    parseDocumentWrite(await db.rpc("unlink_opportunity_document", { p_id: linkId }), "opportunity_documents"),
};
