"use client";

import { useState } from "react";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { Disclosure } from "@/components/Disclosure";
import { IconFolder, IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { Tag } from "@/components/ui";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { defaultDocumentUse } from "@/lib/documents/defaultDocumentUse";
import { documentsApi } from "@/lib/documents/documentsApi";
import { documentWriteError } from "@/lib/documents/documentWriteError";
import type { OpportunityDocument } from "@/lib/documents/LibraryDocument";
import { libraryNote } from "@/lib/documents/libraryNote";
import { linkedDocumentText } from "@/lib/documents/linkedDocumentText";
import { documentsSummary } from "@/lib/jobFolds/documentsSummary";
import { ChangeVersionSheet } from "./ChangeVersionSheet";
import { DocumentPickerSheet } from "./DocumentPickerSheet";
import { openDocumentFile } from "./openDocumentFile";
import { useJobDocuments } from "./useJobDocuments";
import s from "@/components/resume/resume.module.css";

/**
 * The Documents section of a job's page: which version of each library document was meant
 * for this job or sent with it, shown exactly as it was when chosen (the link's snapshot),
 * however the library has changed since. Before the library exists on this database it
 * renders nothing, so the page is as it was.
 */
export function JobDocumentsSection({ job }: { job: { kind: "application" | "reminder"; id: string } }) {
  const { state, links, library, libraryFailed, reload } = useJobDocuments(job.id);
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [changing, setChanging] = useState<OpportunityDocument | null>(null);
  const [removing, setRemoving] = useState<OpportunityDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state === "loading" || state === "unavailable") return null;

  const saved = (err: string | null) => {
    setError(err);
    void reload();
  };

  const setUse = async (l: OpportunityDocument) => {
    const use = l.use === "submitted" ? "intended" : "submitted";
    setBusy(true);
    setError(null);
    const w = await documentsApi.setUse(l.id, use);
    setBusy(false);
    if (w.status !== "saved") return saved(documentWriteError(w));
    announceDocumentWrite(`${l.documentName} marked ${use}`, w);
    saved(null);
  };

  const remove = async (l: OpportunityDocument) => {
    setBusy(true);
    setError(null);
    const w = await documentsApi.unlink(l.id);
    setBusy(false);
    if (w.status !== "saved") return saved(documentWriteError(w));
    announceDocumentWrite(`${l.documentName} removed from this job`, w);
    setOpen(null);
    saved(null);
  };

  const view = async (l: OpportunityDocument, download = false) => {
    setError(null);
    if (!l.path || !(await openDocumentFile({ path: l.path, fileName: l.fileName, fileType: l.fileType }, download))) {
      setError(`Couldn't ${download ? "download" : "open"} that file.`);
    }
  };

  return (
    <>
      <Disclosure icon={<IconFolder size={18} />} title="Documents" label="Documents"
        summary={state === "failed" ? "Couldn’t load" : documentsSummary(links)}>
        {state === "failed" ? (
          <LoadFailed message="Couldn’t load this job’s documents." onRetry={reload} />
        ) : links.length > 0 && (
          <div>
            {links.map((l) => {
              const t = linkedDocumentText(l);
              const note = libraryNote(l, library);
              const expanded = open === l.id;
              return (
                <div key={l.id} className={s.attachItem}>
                  <div className={s.fileRow}>
                    {l.format === "link" && l.url ? (
                      <a className={s.fileOpen} href={l.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                        <span className={s.fileName}>{t.name}</span>
                        <span className={s.meta}>{t.kind} · {t.detail}</span>
                      </a>
                    ) : (
                      <button type="button" className={s.fileOpen} disabled={!l.path} aria-label={`Open ${t.name}`} onClick={() => view(l)}>
                        <span className={s.fileName}>{t.name}</span>
                        <span className={s.meta}>{t.kind} · {t.detail}</span>
                      </button>
                    )}
                    <Tag tone={l.use === "submitted" ? "tag-1" : "tag-outline"}>{t.marker}</Tag>
                    <button type="button" className="btn btn-ghost btn-sm" aria-expanded={expanded} aria-label={`Options for ${t.name}`} onClick={() => setOpen(expanded ? null : l.id)}>
                      {expanded ? "Done" : "Options"}
                    </button>
                  </div>
                  {note && <p className={s.note}>{note}</p>}
                  {expanded && (
                    <div className={s.actions} style={{ paddingBottom: "var(--s-2)" }}>
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setUse(l)}>
                        {l.use === "submitted" ? "Back to intended" : "Mark submitted"}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => (setError(null), setChanging(l))}>
                        Change version
                      </button>
                      {l.format === "file" && l.path && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => view(l, true)}>
                          Download
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} disabled={busy} onClick={() => setRemoving(l)}>
                        Remove from job
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}

        {state === "ready" && (
          <div className={s.actions}>
            <button type="button" className="btn btn-sm" onClick={() => (setError(null), setPicking(true))}>
              <IconPlus size={14} /> Add document
            </button>
            {links.length === 0 && <span className={s.meta}>From your library. A file just for this job goes in Attachments.</span>}
          </div>
        )}
      </Disclosure>
      {picking && (
        <DocumentPickerSheet
          recordId={job.id}
          defaultUse={defaultDocumentUse(job.kind)}
          links={links}
          library={library}
          libraryFailed={libraryFailed}
          onRetryLibrary={reload}
          onClose={() => setPicking(false)}
          onSaved={saved}
        />
      )}
      {changing && (
        <ChangeVersionSheet
          recordId={job.id}
          link={changing}
          library={library}
          libraryFailed={libraryFailed}
          onRetryLibrary={reload}
          onClose={() => setChanging(null)}
          onSaved={(err) => (setOpen(null), saved(err))}
        />
      )}
      {removing && (
        <ConfirmSheet title="Remove from this job?" confirmLabel="Remove" onConfirm={() => remove(removing)} onClose={() => setRemoving(null)}>
          {removing.documentName} will no longer be listed on this job. Your library keeps the document and every version.
        </ConfirmSheet>
      )}
    </>
  );
}
