"use client";

import { useRef, useState } from "react";
import { Segmented } from "@/components/ui";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentsApi } from "@/lib/documents/documentsApi";
import { documentWriteError } from "@/lib/documents/documentWriteError";
import type { DocumentKind, LibraryDocument } from "@/lib/documents/LibraryDocument";
import type { DocumentWriteSaved } from "@/lib/documents/parseDocumentWrite";
import { ATTACHMENT_ACCEPT } from "@/lib/jobAttachments";
import s from "@/components/resume/resume.module.css";

const NEW = "";

export type UploadedVersion = {
  document: { id: string; kind: DocumentKind; name: string };
  versionId: string;
  write: DocumentWriteSaved;
  /** What the toast says about the library part, if the job part doesn't go ahead. */
  text: string;
};

/**
 * "Upload new" in the job page's picker: a file or link as a new library document, or as a
 * new version (and working copy) of one already there. It only adds to the library; the
 * picker then links it. A failed upload keeps the file and its uploaded path, so Retry
 * records it without uploading again.
 */
export function JobDocumentUploadForm({ library, documentId: startDoc, onAdded, onCancel }: {
  library: LibraryDocument[];
  /** Start as a new version of this document. */
  documentId?: string;
  onAdded: (added: UploadedVersion) => void;
  onCancel: () => void;
}) {
  const docs = library.filter((d) => !d.archived);
  const [into, setInto] = useState(startDoc ?? NEW);
  const [kind, setKind] = useState<DocumentKind>("resume");
  const [name, setName] = useState("");
  const [source, setSource] = useState<"file" | "link">("file");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  // The path a failed try uploaded to, for Retry (null: upload again).
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const target = docs.find((d) => d.id === into) ?? null;
  const ready = (target || name.trim()) && (source === "file" ? !!file : !!url.trim());

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setUploaded(null);
    setError(null);
    if (!target && !name.trim()) setName(f.name.replace(/\.[^.]+$/, ""));
  };

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const lbl = label.trim() || null;
    const doc = target ? { id: target.id, kind: target.kind, name: target.name } : { id: "", kind, name: name.trim() };
    const text = target ? `new version of ${doc.name}` : `${doc.name} added to your library`;
    let write: DocumentWriteSaved | null = null;
    if (source === "file" && file) {
      const up = target ? await documentsApi.addFile(target.id, file, { label: lbl }, uploaded) : await documentsApi.createWithFile({ kind, name: doc.name, label: lbl }, file, uploaded);
      if (up.status === "saved") write = up.write;
      else if (up.status === "refused") (setUploaded(null), setError(up.reason));
      else (setUploaded(up.path), setError(`${file.name}: upload failed.`));
    } else {
      const w = target ? await documentsApi.addLink(target.id, url, { label: lbl }) : await documentsApi.create({ kind, name: doc.name, url, label: lbl });
      if (w.status === "saved") write = w;
      else setError(documentWriteError(w));
    }
    setBusy(false);
    if (!write) return;
    if (!write.versionId || !(write.documentId ?? target?.id)) return setError("Couldn't save. Try again.");
    onAdded({ document: { ...doc, id: write.documentId ?? doc.id }, versionId: write.versionId, write, text });
  };

  return (
    <form onSubmit={(e) => (e.preventDefault(), submit())}>
      <div className="form">
        <label className="field full">
          <span className="label">Add to</span>
          <select className="input" value={into} onChange={(e) => (setInto(e.target.value), setUploaded(null))}>
            <option value={NEW}>New document</option>
            {DOCUMENT_KINDS.map((k) => {
              const of = docs.filter((d) => d.kind === k.key);
              return of.length ? (
                <optgroup key={k.key} label={k.label}>
                  {of.map((d) => (
                    <option key={d.id} value={d.id}>
                      New version of {d.name}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </label>
        {!target && (
          <>
            <label className="field">
              <span className="label">Type</span>
              <select className="input" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
                {DOCUMENT_KINDS.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="label">Name</span>
              <input className="input" value={name} maxLength={200} placeholder="General resume" onChange={(e) => setName(e.target.value)} />
            </label>
          </>
        )}
        <div className="field full">
          <Segmented
            options={[
              { value: "file", label: "File" },
              { value: "link", label: "Link" },
            ]}
            value={source}
            onChange={(v) => (setSource(v), setError(null))}
          />
        </div>
        {source === "file" ? (
          <div className="field full">
            <div className={s.actions}>
              <button type="button" className="btn btn-sm" onClick={() => input.current?.click()}>
                {file ? "Choose another file" : "Choose file"}
              </button>
              <span className={s.note} style={{ overflowWrap: "anywhere" }}>{file ? file.name : "PDF, Word, Pages, image or text, up to 10 MB"}</span>
            </div>
            <input
              ref={input}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = ""; // choosing the same file again still fires
                pick(f);
              }}
            />
          </div>
        ) : (
          <label className="field full">
            <span className="label">Link</span>
            <input className="input" type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
        )}
        <label className="field full">
          <span className="label">Version label (optional)</span>
          <input className="input" value={label} maxLength={200} placeholder="Fall 2026" onChange={(e) => setLabel(e.target.value)} />
        </label>
      </div>
      {error && (
        <p className={s.error} role="alert" style={{ marginTop: "var(--s-3)" }}>
          {error}
        </p>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          Back
        </button>
        <button type="submit" className="btn btn-primary" disabled={!ready || busy}>
          {busy ? "Saving…" : uploaded ? "Retry" : "Add"}
        </button>
      </div>
    </form>
  );
}
