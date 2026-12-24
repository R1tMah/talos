"use client";

import { useState } from "react";
import { CopyLegacyFileSheet } from "@/components/documents/library/CopyLegacyFileSheet";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { documentsApi } from "@/lib/documents/documentsApi";
import type { LegacyDocumentFile, LibraryDocument } from "@/lib/documents/LibraryDocument";
import { loadDocumentLibrary } from "@/lib/documents/loadDocumentLibrary";
import type { DocumentWriteSaved } from "@/lib/documents/parseDocumentWrite";
import type { ResumeOwner } from "@/lib/resumeData";
import { dataChanged } from "@/lib/undo";

/**
 * Add to Documents, for a resume PDF attached to this job (from Overleaf by the extension, or by
 * hand): 9C's Add to library sheet copies it into the library (the original row and file stay),
 * then the copy is linked to this job, as sent for an application and as intended for a saved
 * role. One Undo takes back the copy and the link.
 */
export function AddPdfToDocuments({ owner, file, onDone }: { owner: ResumeOwner; file: LegacyDocumentFile; onDone: () => void }) {
  const [library, setLibrary] = useState<LibraryDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setError(null);
    setBusy(true);
    const res = await loadDocumentLibrary();
    setBusy(false);
    if (res.status !== "ready") return setError("Couldn’t open Documents. Try again.");
    setLibrary(res.data);
  };

  const saved = async (copy: DocumentWriteSaved) => {
    setLibrary(null);
    if (!copy.versionId) return onDone();
    const link = await documentsApi.link(owner.id, copy.versionId, owner.kind === "application" ? "submitted" : "intended");
    if (link.status !== "saved") {
      setError("Added to Documents, but it couldn’t be linked to this job. Choose it under Documents above.");
      dataChanged();
      return onDone();
    }
    const actionIds = [...copy.actionIds, ...link.actionIds];
    announceDocumentWrite("added to Documents and linked to this job", { ...link, actionIds, actionId: link.actionId ?? copy.actionId });
    dataChanged();
    onDone();
  };

  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`Add ${file.fileName} to Documents`} onClick={open}>
        {busy ? "Opening…" : "Add to Documents"}
      </button>
      {error && (
        <span role="alert" className="faint" style={{ flexBasis: "100%" }}>
          {error}
        </span>
      )}
      {library && <CopyLegacyFileSheet file={file} documents={library} onClose={() => setLibrary(null)} onSaved={saved} />}
    </>
  );
}
