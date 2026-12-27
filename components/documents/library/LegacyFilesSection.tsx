"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import type { LibraryDocument, LegacyDocumentFile } from "@/lib/documents/LibraryDocument";
import { legacyFileJob } from "@/lib/documents/legacyFileJob";
import { loadLegacyDocumentFiles } from "@/lib/documents/loadLegacyDocumentFiles";
import { openDocumentFile } from "@/lib/documents/openDocumentFile";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { fmtFullDay, toISO } from "@/lib/date";
import { typeWord } from "@/lib/jobAttachments";
import { fmtBytes } from "@/lib/resume";
import { CopyLegacyFileSheet } from "./CopyLegacyFileSheet";
import { softBreaks } from "@/lib/softBreaks";
import s from "./library.module.css";

/**
 * "Files already on your applications": resume PDFs and job attachment files, each with its job,
 * opened or downloaded from where it is. Add to library copies one into the library (a new
 * document, or a new version of one); the original stays exactly where it was. Folded when
 * there are more than five. Nothing shows when there are none, or on a database without the
 * library.
 */
export function LegacyFilesSection({ documents, onCopied }: { documents: LibraryDocument[]; onCopied: () => void }) {
  const load = useCallback(() => loadLegacyDocumentFiles(), []);
  const { result, stale, reload } = useDocumentLoad(load);
  const [copying, setCopying] = useState<LegacyDocumentFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!result || result.status === "unavailable" || result.status === "not_found") return null;
  if (result.status === "failed") {
    return (
      <section className={s.section} aria-label="Files already on your applications">
        <span className="label">Files already on your applications</span>
        <LoadFailed message="Couldn’t load the files on your applications." onRetry={reload} />
      </section>
    );
  }
  const files = result.data;
  if (files.length === 0) return null;

  const open = async (f: LegacyDocumentFile, download: boolean) => {
    setError(null);
    if (!(await openDocumentFile({ path: f.path, fileName: f.fileName, fileType: f.fileType, bucket: f.bucket }, download))) {
      setError(`Couldn’t ${download ? "download" : "open"} ${f.fileName}.`);
    }
  };

  const list = (
    <div className="card pad">
      {files.map((f) => {
        const job = legacyFileJob(f);
        return (
          <div key={`${f.sourceTable}:${f.sourceId}`} className={s.item}>
            <div className={s.itemTitle}>
              <span className={s.itemName}>{softBreaks(f.fileName)}</span>
              <span className={s.meta}>
                {job.href ? <Link href={job.href} className={s.link}>{job.title}</Link> : job.title}
                {" · "}
                {[typeWord(f.fileType), f.bytes != null ? fmtBytes(f.bytes) : "", fmtFullDay(toISO(new Date(f.created)))].filter(Boolean).join(" · ")}
              </span>
            </div>
            <div className={s.actions}>
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Open ${f.fileName}`} onClick={() => open(f, false)}>Open</button>
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Download ${f.fileName}`} onClick={() => open(f, true)}>Download</button>
              {f.copiedVersionId ? (
                <span className="tag tag-outline">In library</span>
              ) : (
                <button type="button" className="btn btn-sm" aria-label={`Add ${f.fileName} to library`} onClick={() => (setError(null), setCopying(f))}>
                  Add to library
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  const title = `Files already on your applications (${files.length})`;
  return (
    <section className={s.section} aria-label="Files already on your applications">
      {stale && <LoadFailed message="Couldn’t refresh the files on your applications." onRetry={reload} />}
      {files.length > 5 ? (
        <details className={s.fold}>
          <summary className="label">{title}</summary>
          {list}
        </details>
      ) : (
        <>
          <span className="label">{title}</span>
          {list}
        </>
      )}
      <p className={s.note}>Adding one makes a copy in Documents. The file on the application stays as it is.</p>
      {error && <p className={s.error} role="alert">{error}</p>}
      {copying && (
        <CopyLegacyFileSheet
          file={copying}
          documents={documents}
          onClose={() => setCopying(null)}
          onSaved={() => (setCopying(null), void reload(), onCopied())}
        />
      )}
    </section>
  );
}
