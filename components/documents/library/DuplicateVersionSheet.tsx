"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentsApi } from "@/lib/documents/documentsApi";
import type { DocumentKind, DocumentVersion, LibraryDocument } from "@/lib/documents/LibraryDocument";
import { versionTitle } from "@/lib/documents/versionTitle";
import s from "./library.module.css";

/**
 * Duplicate a version: as a new version of the same document (optionally the working copy), or
 * as the first version of a new document. Same file (shared, not uploaded again) or same link;
 * a blank label keeps the original's.
 */
export function DuplicateVersionSheet({ doc, version, onClose, onSaved }: {
  doc: LibraryDocument;
  version: DocumentVersion;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [into, setInto] = useState<"same" | "new">("same");
  const [kind, setKind] = useState<DocumentKind>(doc.kind);
  const [name, setName] = useState(`${doc.name} copy`.slice(0, 200));
  const [label, setLabel] = useState("");
  const [makeCurrent, setMakeCurrent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const trimmed = name.trim();
    if (into === "new" && !trimmed) return setError("Give it a name.");
    setBusy(true);
    const lbl = label.trim() || null;
    const w = into === "same"
      ? await documentsApi.duplicate(version, { documentId: doc.id, label: lbl, makeCurrent })
      : await documentsApi.duplicate(version, { kind, name: trimmed, label: lbl });
    setBusy(false);
    if (w.status === "saved") {
      announceDocumentWrite(into === "same" ? `copy of ${versionTitle(version)}` : `${trimmed} added`, w);
      return onSaved();
    }
    setError(w.status === "invalid" ? w.detail : w.status === "not_found" ? "That version was removed." : "Couldn't save. Try again.");
  };

  return (
    <Sheet title="Duplicate version" onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => (e.preventDefault(), void save())}>
        <p className="field full sheet-intro" style={{ overflowWrap: "anywhere" }}>{versionTitle(version)}</p>
        <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label">Copy it as</legend>
          <label className={s.choice}>
            <input type="radio" name="into" checked={into === "same"} onChange={() => setInto("same")} /> A new version of {doc.name}
          </label>
          <label className={s.choice}>
            <input type="radio" name="into" checked={into === "new"} onChange={() => setInto("new")} /> A new document
          </label>
        </fieldset>
        {into === "new" && (
          <>
            <label className="field">
              <span className="label">Kind</span>
              <select className="input" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
                {DOCUMENT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="label">Name</span>
              <input className="input" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
            </label>
          </>
        )}
        <label className="field full">
          <span className="label">Version label</span>
          <input className="input" value={label} maxLength={200} placeholder={version.label ? `Blank keeps “${version.label}”` : "Optional"} onChange={(e) => setLabel(e.target.value)} />
        </label>
        {into === "same" && (
          <div className="field full">
            <span className="toggle">
              <span className="muted">{makeCurrent ? "Becomes the working copy" : "Kept as another version"}</span>
              <button type="button" role="switch" className="switch" aria-checked={makeCurrent} aria-label="Make it the working copy" onClick={() => setMakeCurrent(!makeCurrent)} />
            </span>
          </div>
        )}
        {error && <p className={`field full ${s.error}`} role="alert">{error}</p>}
        <div className={`field full ${s.actions}`}>
          <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Duplicate"}</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  );
}
