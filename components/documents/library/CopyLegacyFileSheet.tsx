"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentChoices } from "@/lib/documents/documentChoices";
import { documentsApi } from "@/lib/documents/documentsApi";
import { legacyCopyDefaults } from "@/lib/documents/legacyCopyDefaults";
import type { DocumentKind, LegacyDocumentFile, LibraryDocument } from "@/lib/documents/LibraryDocument";
import type { DocumentWriteSaved } from "@/lib/documents/parseDocumentWrite";
import s from "./library.module.css";

/**
 * Add to library, for a file already on an application: into a new document (kind and name,
 * prefilled), or as a new version of one already there. The file is copied; the original row
 * and file aren't touched. A failed copy keeps what was uploaded and offers Retry.
 */
export function CopyLegacyFileSheet({ file, documents, onClose, onSaved }: {
  file: LegacyDocumentFile;
  documents: LibraryDocument[];
  onClose: () => void;
  /** Gets the copy's write (its version), so a caller can also link it to a job. */
  onSaved: (write: DocumentWriteSaved) => void;
}) {
  const choices = documentChoices(documents);
  const defaults = legacyCopyDefaults(file);
  const [into, setInto] = useState<"new" | "existing">("new");
  const [kind, setKind] = useState<DocumentKind>(defaults.kind);
  const [name, setName] = useState(defaults.name);
  const [documentId, setDocumentId] = useState(choices[0]?.id ?? "");
  const [makeCurrent, setMakeCurrent] = useState(true);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const target = into === "new" ? { kind, name: name.trim() } : { documentId, makeCurrent };
    if ("name" in target && !target.name) return setError("Give it a name.");
    if ("documentId" in target && !target.documentId) return setError("Pick a document.");
    setBusy(true);
    const res = await documentsApi.copyLegacyFile(file, target, uploaded);
    setBusy(false);
    if (res.status === "saved") {
      const doc = choices.find((d) => d.id === documentId);
      announceDocumentWrite("name" in target ? `${target.name} added` : `new version of ${doc?.name ?? "a document"}`, res.write);
      return onSaved(res.write);
    }
    if (res.status === "refused") {
      setFailed(false);
      setUploaded(null);
      return setError(res.reason);
    }
    setFailed(true);
    setUploaded(res.path);
    setError(`${file.fileName}: copy failed.`);
  };

  // A path already uploaded belongs to the document it was uploaded for, so the target is fixed once one exists.
  const locked = busy || !!uploaded;
  return (
    <Sheet title="Add to library" onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => (e.preventDefault(), void save())}>
        <p className="field full sheet-intro" style={{ overflowWrap: "anywhere" }}>{file.fileName}</p>
        {choices.length > 0 && (
          <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label">Add it as</legend>
            <label className={s.choice}>
              <input type="radio" name="into" checked={into === "new"} disabled={locked} onChange={() => setInto("new")} /> A new document
            </label>
            <label className={s.choice}>
              <input type="radio" name="into" checked={into === "existing"} disabled={locked} onChange={() => setInto("existing")} /> A new version of a document
            </label>
          </fieldset>
        )}
        {into === "new" ? (
          <>
            <label className="field">
              <span className="label">Kind</span>
              <select className="input" value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as DocumentKind)}>
                {DOCUMENT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="label">Name</span>
              <input className="input" value={name} maxLength={200} disabled={busy} onChange={(e) => setName(e.target.value)} />
            </label>
          </>
        ) : (
          <>
            <label className="field full">
              <span className="label">Document</span>
              <select className="input" value={documentId} disabled={locked} onChange={(e) => setDocumentId(e.target.value)}>
                {choices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({DOCUMENT_KINDS.find((k) => k.key === d.kind)?.label})
                  </option>
                ))}
              </select>
            </label>
            <div className="field full">
              <span className="toggle">
                <span className="muted">{makeCurrent ? "Becomes the working copy" : "Kept as another version"}</span>
                <button type="button" role="switch" className="switch" aria-checked={makeCurrent} aria-label="Make it the working copy" disabled={busy} onClick={() => setMakeCurrent(!makeCurrent)} />
              </span>
            </div>
          </>
        )}
        {error && <p className={`field full ${s.error}`} role="alert">{error}</p>}
        <div className={`field full ${s.actions}`}>
          <button type="submit" className="btn" disabled={busy}>{busy ? "Copying…" : failed ? "Retry" : "Add to library"}</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  );
}
