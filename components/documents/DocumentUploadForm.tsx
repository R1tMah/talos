"use client";

import { useRef, useState } from "react";
import { Segmented } from "@/components/ui";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { checkDocumentFile } from "@/lib/documents/checkDocumentFile";
import { checkDocumentLink } from "@/lib/documents/checkDocumentLink";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentNameFromFile } from "@/lib/documents/documentNameFromFile";
import { documentsApi } from "@/lib/documents/documentsApi";
import type { DocumentKind } from "@/lib/documents/LibraryDocument";
import type { DocumentWrite } from "@/lib/documents/parseDocumentWrite";
import { ATTACHMENT_ACCEPT, typeWord } from "@/lib/jobAttachments";
import { fmtBytes } from "@/lib/resume";
import s from "./documents.module.css";

const writeError = (w: Exclude<DocumentWrite, { status: "saved" }>) =>
  w.status === "invalid" ? w.detail
  : w.status === "not_found" ? "That document was removed."
  : w.status === "unavailable" ? "Documents aren't available yet."
  : "Couldn't save. Try again.";

/**
 * Upload a file (or add a link) to the library. With no `document`, it makes a new document:
 * kind (Resume by default) and a name, prefilled from the file's name. With one, it adds a
 * version to it, which becomes the working copy unless the switch is turned off
 * (`makeCurrent` sets where it starts). The file is checked before anything is sent. A failed
 * upload keeps the chosen file and offers Retry, which reuses the upload that worked so the
 * file isn't sent twice. A saved write shows its Undo toast, then `onSaved` (reload there).
 */
export function DocumentUploadForm({ document, makeCurrent: makeCurrentAtFirst = true, onSaved, onCancel }: {
  document?: { id: string; name: string } | null;
  makeCurrent?: boolean;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"file" | "link">("file");
  const [file, setFile] = useState<File | null>(null);
  const [fileType, setFileType] = useState<string | null>(null);
  // The path of an upload that worked but wasn't recorded: Retry records it without uploading again.
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [link, setLink] = useState("");
  const [kind, setKind] = useState<DocumentKind>("resume");
  const [name, setName] = useState("");
  const [named, setNamed] = useState(false);
  const [label, setLabel] = useState("");
  const [makeCurrent, setMakeCurrent] = useState(makeCurrentAtFirst);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = (f: File | undefined) => {
    setError(null);
    setFailed(false);
    setUploaded(null);
    if (!f) return;
    const check = checkDocumentFile(f);
    if (!check.ok) {
      setFile(null);
      setError(check.reason);
      return;
    }
    setFile(f);
    setFileType(check.type);
    if (!named) setName(documentNameFromFile(f.name));
  };

  const saved = (text: string, w: Extract<DocumentWrite, { status: "saved" }>) => {
    announceDocumentWrite(text, w);
    onSaved();
  };

  const submit = async () => {
    setError(null);
    const trimmed = name.trim();
    if (!document && !trimmed) return setError("Give it a name.");
    const opts = { label: label.trim() || null, makeCurrent };
    const text = document ? (makeCurrent ? `new working copy of ${document.name}` : `new version of ${document.name}`) : `${trimmed} added`;
    if (mode === "link") {
      const check = checkDocumentLink(link);
      if (!check.ok) return setError(check.reason);
      setBusy(true);
      const w = document ? await documentsApi.addLink(document.id, link, opts) : await documentsApi.create({ kind, name: trimmed, url: link, label: opts.label });
      setBusy(false);
      return w.status === "saved" ? saved(text, w) : setError(writeError(w));
    }
    if (!file) return setError("Choose a file.");
    setBusy(true);
    const res = document
      ? await documentsApi.addFile(document.id, file, opts, uploaded)
      : await documentsApi.createWithFile({ kind, name: trimmed, label: opts.label }, file, uploaded);
    setBusy(false);
    if (res.status === "saved") return saved(text, res.write);
    if (res.status === "refused") {
      setFailed(false);
      setUploaded(null);
      return setError(res.reason);
    }
    setFailed(true);
    setUploaded(res.path);
    setError(`${file.name}: upload failed.`);
  };

  const ready = mode === "file" ? !!file : !!link.trim();
  return (
    <form className={s.form} noValidate onSubmit={(e) => (e.preventDefault(), void submit())}>
      <Segmented
        options={[{ value: "file", label: "File" }, { value: "link", label: "Link" }]}
        value={mode}
        onChange={(m) => (setMode(m), setError(null))}
      />
      {mode === "file" ? (
        <div className={s.pick}>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            {file ? "Choose another file" : "Choose file"}
          </button>
          <input
            ref={input}
            type="file"
            accept={ATTACHMENT_ACCEPT}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ""; // choosing the same file again still fires
              choose(f);
            }}
          />
          <span className={s.picked} aria-live="polite">
            {file ? `${file.name} · ${typeWord(fileType)} · ${fmtBytes(file.size)}` : "PDF, Word, Pages, image or text, up to 10 MB"}
          </span>
        </div>
      ) : (
        <label className="field">
          <span className="label">Link</span>
          <input
            className="input"
            type="text"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Portfolio, website or shared file"
            value={link}
            onChange={(e) => (setLink(e.target.value), setError(null))}
          />
        </label>
      )}
      {!document && (
        <div className="form">
          <label className="field">
            <span className="label">Kind</span>
            <select className="input" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
              {DOCUMENT_KINDS.map((k) => (
                <option key={k.key} value={k.key}>{k.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Name</span>
            <input className="input" value={name} maxLength={200} placeholder="e.g. General resume" onChange={(e) => (setName(e.target.value), setNamed(true))} />
          </label>
        </div>
      )}
      <label className="field">
        <span className="label">Version label</span>
        <input className="input" value={label} maxLength={200} placeholder="Optional, e.g. Fall 2026" onChange={(e) => setLabel(e.target.value)} />
      </label>
      {document && (
        <div className="field">
          <span className="toggle">
            <span className="muted">{makeCurrent ? "Becomes the working copy" : "Kept as another version"}</span>
            <button type="button" role="switch" className="switch" aria-checked={makeCurrent} aria-label="Make it the working copy" onClick={() => setMakeCurrent(!makeCurrent)} />
          </span>
        </div>
      )}
      {error && <p className={s.error} role="alert">{error}</p>}
      <div className={s.actions}>
        <button type="submit" className="btn" disabled={busy || !ready}>
          {busy ? (mode === "file" ? "Uploading…" : "Saving…") : failed ? "Retry" : mode === "file" ? "Upload" : "Add link"}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
