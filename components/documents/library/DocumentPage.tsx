"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { DocumentUploadForm } from "@/components/documents/DocumentUploadForm";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentsApi } from "@/lib/documents/documentsApi";
import type { JobName } from "@/lib/documents/JobName";
import type { DocumentVersion } from "@/lib/documents/LibraryDocument";
import { loadDocumentHistory } from "@/lib/documents/loadDocumentHistory";
import { loadJobNames } from "@/lib/documents/loadJobNames";
import { openDocumentFile } from "@/lib/documents/openDocumentFile";
import type { DocumentWrite } from "@/lib/documents/parseDocumentWrite";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { usedForJobs } from "@/lib/documents/usedForJobs";
import { versionTitle } from "@/lib/documents/versionTitle";
import { RESUME_DOCUMENTS } from "@/lib/resumeTab";
import { DuplicateVersionSheet } from "./DuplicateVersionSheet";
import { EditDocumentSheet } from "./EditDocumentSheet";
import { UseForJobsSheet } from "./UseForJobsSheet";
import { softBreaks } from "@/lib/softBreaks";
import { useFitHeading } from "@/lib/useFitHeading";
import s from "./library.module.css";
import { VersionItem, type VersionCommand } from "./VersionItem";

type Confirm = { what: "document" } | { what: "version"; version: DocumentVersion };

const failedText = (w: Exclude<DocumentWrite, { status: "saved" }>) =>
  w.status === "invalid" ? w.detail : w.status === "not_found" ? "That was removed meanwhile." : "Couldn’t save. Try again.";

/**
 * One document (/tabs/resume/documents/[id], back to Documents on the Resume page): its name and kind, the working copy in a card of its own,
 * then the other versions, newest first, each with where it was used. Replace working copy
 * uploads a new version that becomes it; the old one stays as a version. Every change shows Undo.
 */
export function DocumentPage({ id }: { id: string }) {
  const router = useRouter();
  const load = useCallback(() => loadDocumentHistory(id), [id]);
  const { result, stale, reload } = useDocumentLoad(load);
  // Job names for "Used for", read once the links are known. null: not read (yet, or it failed).
  const [jobs, setJobs] = useState<Map<string, JobName> | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [duplicating, setDuplicating] = useState<DocumentVersion | null>(null);
  const [usingFor, setUsingFor] = useState<DocumentVersion | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useFitHeading(heading, "var(--t-xl)", result?.status === "ready" ? result.data.document.name : undefined);

  const opportunityIds = result?.status === "ready" ? Object.values(result.data.usedBy).flat().map((l) => l.opportunityId).sort().join(",") : "";
  useEffect(() => {
    let live = true;
    void loadJobNames(opportunityIds ? opportunityIds.split(",") : []).then((m) => live && setJobs(m));
    return () => {
      live = false;
    };
  }, [opportunityIds]);

  if (!result) return <PageSkeleton />;
  const header = (title?: string) => <ScreenHeader title={title} back={RESUME_DOCUMENTS} />;
  if (result.status !== "ready") {
    return (
      <main className="screen">
        {header("Document")}
        {result.status === "failed" ? (
          <LoadFailed message="Couldn’t load this document." onRetry={reload} />
        ) : result.status === "not_found" ? (
          <p className="muted">This document was removed, or isn’t yours. <Link href={RESUME_DOCUMENTS} className={s.link}>All documents</Link></p>
        ) : (
          <p className="muted">Documents aren’t available yet.</p>
        )}
      </main>
    );
  }

  const { document: doc, usedBy } = result.data;
  const working = doc.workingCopy;
  const others = doc.versions.filter((v) => v.id !== working?.id);
  const kindLabel = DOCUMENT_KINDS.find((k) => k.key === doc.kind)?.label ?? "Other";

  const write = async (text: string, w: Promise<DocumentWrite>) => {
    setError(null);
    const res = await w;
    if (res.status === "saved") announceDocumentWrite(text, res);
    else setError(failedText(res));
    await reload();
    return res.status === "saved";
  };

  const command = async (c: VersionCommand, v: DocumentVersion) => {
    setError(null);
    const title = versionTitle(v);
    if (c === "open" || c === "download") {
      if (!v.path || !(await openDocumentFile({ path: v.path, fileName: v.fileName, fileType: v.fileType }, c === "download"))) {
        setError(`Couldn’t ${c} ${title}.`);
      }
    } else if (c === "make-working") await write(`${title} is the working copy`, documentsApi.setWorkingCopy(doc.id, v.id));
    else if (c === "duplicate") setDuplicating(v);
    else if (c === "use-for-jobs") setUsingFor(v);
    else if (c === "archive" || c === "unarchive") await write(`${title} ${c}d`, documentsApi.archiveVersion(v.id, c === "archive"));
    else setConfirm({ what: "version", version: v });
  };

  const setLabel = async (v: DocumentVersion, label: string) => {
    const res = await documentsApi.setVersionLabel(v.id, label);
    if (res.status !== "saved") return failedText(res);
    announceDocumentWrite(label.trim() ? `label “${label.trim()}”` : "label cleared", res);
    await reload();
    return null;
  };

  const item = (v: DocumentVersion) => (
    <VersionItem key={v.id} doc={doc} version={v} used={usedForJobs(usedBy[v.id], jobs)} onCommand={command} onLabel={setLabel} />
  );

  return (
    <main className="screen">
      {header()}
      {stale && <LoadFailed message="Couldn’t refresh this document; showing what was loaded." onRetry={reload} />}

      <div className={s.titleRow}>
        <h1 ref={heading} className={s.title}>{softBreaks(doc.name)}</h1>
        <span className="tag">{kindLabel}</span>
        {doc.archived && <span className="tag tag-outline">Archived</span>}
      </div>

      <div className={s.toolbar}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => (setError(null), setReplacing(true))}>
          {working ? "Replace working copy" : "Upload a version"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Rename or change kind</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void write(`${doc.name} ${doc.archived ? "unarchived" : "archived"}`, documentsApi.archiveDocument(doc.id, !doc.archived))}>
          {doc.archived ? "Unarchive" : "Archive"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={() => setConfirm({ what: "document" })}>Remove</button>
      </div>
      {doc.archived && <p className={s.note}>Archived documents aren’t offered when choosing documents for an application.</p>}
      {error && <p className={s.error} role="alert">{error}</p>}

      <section className={s.section} aria-label="Working copy">
        <span className="label">Working copy</span>
        {working ? (
          <div className={`card pad ${s.working}`}>{item(working)}</div>
        ) : (
          <p className={s.note}>
            {doc.versions.length ? "No working copy. Pick one below with Make working copy, or upload a version." : "No versions yet. Upload one."}
          </p>
        )}
      </section>

      {others.length > 0 && (
        <section className={s.section} aria-label="Other versions">
          <span className="label">{working ? `Other versions (${others.length})` : `Versions (${others.length})`}</span>
          <div className="card pad">{others.map(item)}</div>
        </section>
      )}

      {replacing && (
        <Sheet title={working ? "Replace working copy" : "Upload a version"} onClose={() => setReplacing(false)}>
          {working && <p className="sheet-intro">The current working copy stays as an earlier version.</p>}
          <DocumentUploadForm document={doc} onSaved={() => (setReplacing(false), void reload())} onCancel={() => setReplacing(false)} />
        </Sheet>
      )}
      {editing && <EditDocumentSheet doc={doc} onClose={() => setEditing(false)} onSaved={() => (setEditing(false), void reload())} />}
      {duplicating && (
        <DuplicateVersionSheet doc={doc} version={duplicating} onClose={() => setDuplicating(null)} onSaved={() => (setDuplicating(null), void reload())} />
      )}
      {usingFor && <UseForJobsSheet doc={doc} version={usingFor} onClose={() => setUsingFor(null)} onSaved={() => void reload()} />}
      {confirm?.what === "document" && (
        <ConfirmSheet
          title="Remove document"
          confirmLabel="Remove"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (await write(`${doc.name} removed`, documentsApi.removeDocument(doc.id))) router.push(RESUME_DOCUMENTS);
          }}
        >
          Remove {doc.name} and its versions from Documents? Applications that used it keep their copy.
        </ConfirmSheet>
      )}
      {confirm?.what === "version" && (
        <ConfirmSheet
          title="Remove version"
          confirmLabel="Remove"
          onClose={() => setConfirm(null)}
          onConfirm={() => void write(`${versionTitle(confirm.version)} removed`, documentsApi.removeVersion(confirm.version.id))}
        >
          Remove {versionTitle(confirm.version)}?{confirm.version.id === working?.id ? " This document will have no working copy." : ""} Applications that used it keep their copy.
        </ConfirmSheet>
      )}
    </main>
  );
}
