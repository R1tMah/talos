import { randomUUID } from "node:crypto";

/**
 * A document in the library from an uploaded PDF, as Documents > Upload makes one, or a new
 * version of `documentId` when given. Returns { documentId, versionId }.
 */
export async function addLibraryFile(w, { kind = "resume", name, fileName, label = null, documentId = null, makeCurrent = true }) {
  const folder = documentId ?? randomUUID();
  const path = await w.upload("documents", folder, `${name}${label ? ` (${label})` : ""}`);
  const out = documentId
    ? await w.save("add_document_version", { p_document_id: documentId, p_path: path, p_file_name: fileName, p_label: label, p_make_current: makeCurrent })
    : await w.save("create_document", { p_kind: kind, p_name: name, p_document_id: folder, p_path: path, p_file_name: fileName, p_label: label });
  return { documentId: folder, versionId: documentId ? out.row.id : out.version.id };
}
