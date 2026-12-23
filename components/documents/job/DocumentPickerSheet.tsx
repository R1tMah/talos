"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { Segmented } from "@/components/ui";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentLinkPlan } from "@/lib/documents/documentLinkPlan";
import { documentsApi } from "@/lib/documents/documentsApi";
import { documentWriteError } from "@/lib/documents/documentWriteError";
import type { DocumentKind, DocumentUse, LibraryDocument, OpportunityDocument } from "@/lib/documents/LibraryDocument";
import type { PickerDocument } from "@/lib/documents/pickerDocument";
import { pickerGroups } from "@/lib/documents/pickerGroups";
import { versionChoiceLabel } from "@/lib/documents/versionChoiceLabel";
import { showToast } from "@/lib/undo";
import { linkReplacing } from "./linkReplacing";
import { JobDocumentUploadForm, type UploadedVersion } from "./JobDocumentUploadForm";
import s from "@/components/resume/resume.module.css";

type Choice = { document: { id: string; kind: DocumentKind; name: string }; versionId: string; prior?: UploadedVersion };

const kindWord = (k: DocumentKind) => DOCUMENT_KINDS.find((d) => d.key === k)?.label ?? "Document";

/**
 * "Add document" on a job: the library's documents by kind, each set to its working copy with
 * its other versions a tap away, linked as intended or submitted. A second document of a kind
 * asks whether to replace the one on the job or keep both. "Upload new" adds to the library
 * and links in one go.
 */
export function DocumentPickerSheet({ recordId, defaultUse, links, library, libraryFailed, onRetryLibrary, onClose, onSaved }: {
  recordId: string;
  defaultUse: DocumentUse;
  links: OpportunityDocument[];
  library: LibraryDocument[] | null;
  libraryFailed: boolean;
  onRetryLibrary: () => void;
  onClose: () => void;
  /** After a write, whether or not it went through: the section reloads. */
  onSaved: (error: string | null) => void;
}) {
  const [use, setUse] = useState(defaultUse);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [step, setStep] = useState<{ to: "list" } | { to: "upload"; documentId?: string } | { to: "ask"; choice: Choice; replaces: OpportunityDocument[] }>({ to: "list" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = (err: string | null) => {
    setBusy(false);
    onSaved(err);
    onClose();
  };

  const link = async (c: Choice, replaces: OpportunityDocument[]) => {
    setBusy(true);
    const text = replaces.length
      ? `${c.document.name} replaced ${replaces.map((r) => r.documentName).join(", ")} on this job`
      : `${c.document.name} added to this job`;
    finish(await linkReplacing(recordId, c.versionId, use, replaces, text, c.prior && { write: c.prior.write, text: c.prior.text }));
  };

  const choose = async (c: Choice) => {
    setError(null);
    const plan = documentLinkPlan(links, c.document.kind, c.versionId);
    if (plan.step === "ask") return setStep({ to: "ask", choice: c, replaces: plan.replaces });
    if (plan.step === "link") return link(c, []);
    if (plan.link.use === use) {
      showToast({ text: `${c.document.name} is on this job already.` });
      return onClose();
    }
    setBusy(true);
    const w = await documentsApi.setUse(plan.link.id, use);
    if (w.status !== "saved") return (setBusy(false), setError(documentWriteError(w)));
    announceDocumentWrite(`${c.document.name} marked ${use}`, w);
    finish(null);
  };

  const cancelAsk = (c: Choice) => {
    // The upload stays in the library either way: give it its own Undo.
    if (c.prior) {
      announceDocumentWrite(c.prior.text, c.prior.write);
      onSaved(null);
    }
    setStep({ to: "list" });
  };

  const row = ({ document: d, defaultVersion, choices }: PickerDocument) => {
    const versionId = picked[d.id] ?? defaultVersion?.id ?? "";
    return (
      <div key={d.id} className={s.fileRow} style={{ flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 12rem", minWidth: 0, display: "flex", flexDirection: "column", gap: 4, padding: "var(--s-2) 0" }}>
          <span style={{ overflowWrap: "anywhere" }}>{d.name}</span>
          {choices.length === 0 ? (
            <span className={s.meta}>No versions yet</span>
          ) : choices.length === 1 && versionId ? (
            <span className={s.meta}>{versionChoiceLabel(choices[0], d.workingCopy?.id ?? null)}</span>
          ) : (
            <select className="input" aria-label={`Version of ${d.name}`} value={versionId} onChange={(e) => setPicked({ ...picked, [d.id]: e.target.value })}>
              {!versionId && (
                <option value="" disabled>
                  Choose a version
                </option>
              )}
              {choices.map((v) => (
                <option key={v.id} value={v.id}>
                  {versionChoiceLabel(v, d.workingCopy?.id ?? null)}
                </option>
              ))}
            </select>
          )}
        </div>
        {choices.length === 0 ? (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setStep({ to: "upload", documentId: d.id })}>
            Upload a version
          </button>
        ) : (
          <button type="button" className="btn btn-sm" disabled={busy || !versionId} aria-label={`Choose ${d.name}`} onClick={() => choose({ document: d, versionId })}>
            Choose
          </button>
        )}
      </div>
    );
  };

  if (step.to === "ask") {
    const { choice: c, replaces } = step;
    const names = replaces.map((r) => r.documentName).join(", ");
    return (
      <Sheet title={`Replace the ${kindWord(c.document.kind).toLowerCase()}?`} onClose={() => (cancelAsk(c), onClose())}>
        <p className="sheet-intro">
          This job already has {names}. Replace {replaces.length > 1 ? "them" : "it"} with {c.document.name}, or keep both? Either way, your library keeps every document.
        </p>
        <div className="sheet-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => cancelAsk(c)}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => link(c, [])}>
            Keep both
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => link(c, replaces)}>
            Replace
          </button>
        </div>
      </Sheet>
    );
  }

  if (step.to === "upload" && library) {
    return (
      <Sheet title="Upload new" onClose={onClose}>
        <JobDocumentUploadForm
          library={library}
          documentId={step.documentId}
          onCancel={() => setStep({ to: "list" })}
          onAdded={(added) => choose({ document: added.document, versionId: added.versionId, prior: added })}
        />
      </Sheet>
    );
  }

  const groups = library ? pickerGroups(library) : [];
  return (
    <Sheet title="Add document" onClose={onClose}>
      <div className={s.section}>
        <div className={s.head}>
          <span className="label">Record as</span>
          <Segmented
            options={[
              { value: "intended", label: "Intended" },
              { value: "submitted", label: "Submitted" },
            ]}
            value={use}
            onChange={setUse}
          />
        </div>
        {!library ? (
          libraryFailed ? <LoadFailed message="Couldn’t load your library." onRetry={onRetryLibrary} /> : <p className={s.note}>Loading…</p>
        ) : groups.length === 0 ? (
          <p className={s.note}>Your library has no documents yet. Upload one to use it here and on other jobs.</p>
        ) : (
          groups.map((g) => (
            <div key={g.kind}>
              <span className="label">{g.label}</span>
              {g.documents.map(row)}
            </div>
          ))
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <p className={s.note}>For a file only this job needs, use Attachments instead.</p>
      </div>
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" disabled={!library || busy} onClick={() => setStep({ to: "upload" })}>
          Upload new
        </button>
      </div>
    </Sheet>
  );
}
