"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentsApi } from "@/lib/documents/documentsApi";
import type { DocumentKind, LibraryDocument } from "@/lib/documents/LibraryDocument";
import s from "./library.module.css";

/** Rename a document and change its kind. Applications that used it keep the name they were given. */
export function EditDocumentSheet({ doc, onClose, onSaved }: { doc: LibraryDocument; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(doc.name);
  const [kind, setKind] = useState<DocumentKind>(doc.kind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) return setError("Give it a name.");
    setBusy(true);
    const w = await documentsApi.update(doc.id, { name: trimmed === doc.name ? undefined : trimmed, kind: kind === doc.kind ? undefined : kind });
    setBusy(false);
    if (w.status === "saved") {
      announceDocumentWrite(`${trimmed} updated`, w);
      return onSaved();
    }
    setError(w.status === "invalid" ? w.detail : w.status === "not_found" ? "That document was removed." : "Couldn't save. Try again.");
  };

  return (
    <Sheet title="Edit document" onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => (e.preventDefault(), void save())}>
        <label className="field">
          <span className="label">Kind</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
            {DOCUMENT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Name</span>
          <input className="input" value={name} maxLength={200} autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        <p className={`field full ${s.note}`}>Applications that already used it keep the name they were given.</p>
        {error && <p className={`field full ${s.error}`} role="alert">{error}</p>}
        <div className={`field full ${s.actions}`}>
          <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  );
}
